-- KELASKITA LMS — jalankan seluruh skrip ini di Supabase SQL Editor.
-- Akun yang mendaftar melalui halaman Registrasi otomatis menjadi SISWA.
-- Untuk menjadikan akun tertentu sebagai GURU, lihat panduan README.md.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Pengguna',
  role text not null default 'student' check (role in ('teacher', 'student')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Pengguna'),
    'student'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'teacher'
  );
$$;

create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  subject text not null default 'Akuntansi',
  description text,
  resource_type text not null check (resource_type in ('file', 'embed')),
  file_path text,
  embed_url text,
  created_at timestamptz not null default now(),
  constraint materials_resource_check check (
    (resource_type = 'file' and file_path is not null and embed_url is null) or
    (resource_type = 'embed' and embed_url is not null and file_path is null)
  )
);

create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  subject text not null default 'Akuntansi',
  instructions text not null,
  assessment_type text not null check (assessment_type in ('text', 'file', 'embed')),
  attachment_path text,
  embed_url text,
  max_score numeric(7,2) not null default 100 check (max_score > 0),
  due_at timestamptz,
  created_at timestamptz not null default now(),
  constraint assessments_type_check check (
    (assessment_type = 'text' and attachment_path is null and embed_url is null) or
    (assessment_type = 'file' and attachment_path is not null and embed_url is null) or
    (assessment_type = 'embed' and attachment_path is null and embed_url is not null)
  )
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  response_text text,
  file_path text,
  completed_external boolean not null default false,
  submitted_at timestamptz not null default now(),
  score numeric(7,2),
  feedback text,
  graded_at timestamptz,
  graded_by uuid references public.profiles(id),
  unique (assessment_id, student_id),
  constraint submissions_score_nonnegative check (score is null or score >= 0)
);

create index if not exists materials_created_at_idx on public.materials(created_at desc);
create index if not exists assessments_created_at_idx on public.assessments(created_at desc);
create index if not exists submissions_assessment_idx on public.submissions(assessment_id);
create index if not exists submissions_student_idx on public.submissions(student_id);

alter table public.profiles enable row level security;
alter table public.materials enable row level security;
alter table public.assessments enable row level security;
alter table public.submissions enable row level security;

drop policy if exists "profiles read self or teacher" on public.profiles;
create policy "profiles read self or teacher" on public.profiles
for select to authenticated
using (id = auth.uid() or public.is_teacher());
drop policy if exists "users create own student profile" on public.profiles;
create policy "users create own student profile" on public.profiles
for insert to authenticated
with check (id = auth.uid() and role = 'student');

-- Material dapat dibaca semua pengguna yang sudah login.
drop policy if exists "materials read authenticated" on public.materials;
create policy "materials read authenticated" on public.materials
for select to authenticated using (true);
drop policy if exists "teachers create materials" on public.materials;
create policy "teachers create materials" on public.materials
for insert to authenticated with check (public.is_teacher() and teacher_id = auth.uid());
drop policy if exists "teachers update own materials" on public.materials;
create policy "teachers update own materials" on public.materials
for update to authenticated using (public.is_teacher() and teacher_id = auth.uid())
with check (public.is_teacher() and teacher_id = auth.uid());
drop policy if exists "teachers delete own materials" on public.materials;
create policy "teachers delete own materials" on public.materials
for delete to authenticated using (public.is_teacher() and teacher_id = auth.uid());

-- Asesmen dapat dibaca semua pengguna yang sudah login.
drop policy if exists "assessments read authenticated" on public.assessments;
create policy "assessments read authenticated" on public.assessments
for select to authenticated using (true);
drop policy if exists "teachers create assessments" on public.assessments;
create policy "teachers create assessments" on public.assessments
for insert to authenticated with check (public.is_teacher() and teacher_id = auth.uid());
drop policy if exists "teachers update own assessments" on public.assessments;
create policy "teachers update own assessments" on public.assessments
for update to authenticated using (public.is_teacher() and teacher_id = auth.uid())
with check (public.is_teacher() and teacher_id = auth.uid());
drop policy if exists "teachers delete own assessments" on public.assessments;
create policy "teachers delete own assessments" on public.assessments
for delete to authenticated using (public.is_teacher() and teacher_id = auth.uid());

-- Siswa hanya melihat/mengelola kirimannya sendiri. Guru hanya melihat/menilai
-- kiriman untuk asesmen yang dibuatnya.
drop policy if exists "submissions read student or owning teacher" on public.submissions;
create policy "submissions read student or owning teacher" on public.submissions
for select to authenticated
using (
  student_id = auth.uid() or
  (public.is_teacher() and exists (
    select 1 from public.assessments a
    where a.id = assessment_id and a.teacher_id = auth.uid()
  ))
);
drop policy if exists "students create own submissions" on public.submissions;
create policy "students create own submissions" on public.submissions
for insert to authenticated
with check (
  student_id = auth.uid() and not public.is_teacher() and
  exists (select 1 from public.assessments a where a.id = assessment_id)
);
drop policy if exists "students update ungraded submissions" on public.submissions;
create policy "students update ungraded submissions" on public.submissions
for update to authenticated
using (student_id = auth.uid() and score is null and graded_at is null)
with check (student_id = auth.uid() and score is null and graded_at is null and graded_by is null);
drop policy if exists "teachers grade submissions for own assessments" on public.submissions;
create policy "teachers grade submissions for own assessments" on public.submissions
for update to authenticated
using (
  public.is_teacher() and exists (
    select 1 from public.assessments a
    where a.id = assessment_id and a.teacher_id = auth.uid()
  )
)
with check (
  public.is_teacher() and exists (
    select 1 from public.assessments a
    where a.id = assessment_id and a.teacher_id = auth.uid()
  ) and (graded_by is null or graded_by = auth.uid()) and
  (score is null or score <= (
    select a.max_score from public.assessments a where a.id = assessment_id
  ))
);

-- Bucket privat. File diakses melalui signed URL setelah pengguna login.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('learning-materials', 'learning-materials', false, 26214400,
   array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv','application/csv','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','image/png','image/jpeg','image/webp','text/plain','application/zip']),
  ('assessment-files', 'assessment-files', false, 26214400,
   array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv','application/csv','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','image/png','image/jpeg','image/webp','text/plain','application/zip']),
  ('submission-files', 'submission-files', false, 26214400,
   array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv','application/csv','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','image/png','image/jpeg','image/webp','text/plain','application/zip'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- File materi/soal hanya dapat diunggah guru ke folder miliknya.
drop policy if exists "authenticated read learning files" on storage.objects;
create policy "authenticated read learning files" on storage.objects
for select to authenticated
using (
  bucket_id in ('learning-materials','assessment-files') or
  (
    bucket_id = 'submission-files' and
    (storage.foldername(name))[1] = auth.uid()::text
  ) or
  (
    bucket_id = 'submission-files' and public.is_teacher() and exists (
      select 1
      from public.submissions s
      join public.assessments a on a.id = s.assessment_id
      where s.file_path = storage.objects.name and a.teacher_id = auth.uid()
    )
  )
);
drop policy if exists "teachers upload learning files" on storage.objects;
create policy "teachers upload learning files" on storage.objects
for insert to authenticated
with check (
  bucket_id in ('learning-materials','assessment-files') and
  public.is_teacher() and (storage.foldername(name))[1] = auth.uid()::text
);
drop policy if exists "teachers update learning files" on storage.objects;
create policy "teachers update learning files" on storage.objects
for update to authenticated
using (
  bucket_id in ('learning-materials','assessment-files') and
  public.is_teacher() and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id in ('learning-materials','assessment-files') and
  public.is_teacher() and (storage.foldername(name))[1] = auth.uid()::text
);
drop policy if exists "teachers delete learning files" on storage.objects;
create policy "teachers delete learning files" on storage.objects
for delete to authenticated
using (
  bucket_id in ('learning-materials','assessment-files') and
  public.is_teacher() and (storage.foldername(name))[1] = auth.uid()::text
);

-- Siswa mengunggah jawaban ke folder ID akun masing-masing.
drop policy if exists "students upload submission files" on storage.objects;
create policy "students upload submission files" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'submission-files' and not public.is_teacher() and
  (storage.foldername(name))[1] = auth.uid()::text
);
drop policy if exists "students update own submission files" on storage.objects;
create policy "students update own submission files" on storage.objects
for update to authenticated
using (
  bucket_id = 'submission-files' and not public.is_teacher() and
  (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'submission-files' and not public.is_teacher() and
  (storage.foldername(name))[1] = auth.uid()::text
);
