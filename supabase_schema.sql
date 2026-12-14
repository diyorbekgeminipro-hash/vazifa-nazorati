-- ============================================================================
-- Vazifa Nazorati — Supabase PostgreSQL Schema & Secure RPCs
-- Paste this entire script into Supabase SQL Editor and click "Run".
-- Uses vn_ prefix so existing tables in your project are untouched.
-- ============================================================================

-- 1. Settings table (stores teacher PIN; default is '2026')
CREATE TABLE IF NOT EXISTS public.vn_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.vn_settings (key, value)
VALUES ('teacher_pin', '2026')
ON CONFLICT (key) DO NOTHING;

-- 1b. Teachers table (multi-teacher accounts; Admin manages all teachers)
CREATE TABLE IF NOT EXISTS public.vn_teachers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  login TEXT NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'teacher' CHECK (role IN ('admin', 'teacher')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_vn_teachers_login_lower
  ON public.vn_teachers (lower(login));

-- Seed main Admin account using existing teacher_pin (so existing admin keeps the same password!)
INSERT INTO public.vn_teachers (id, name, login, password, role, is_active)
VALUES (
  'admin_main',
  'Asosiy Ustoz (Admin)',
  'admin',
  COALESCE((SELECT value FROM public.vn_settings WHERE key = 'teacher_pin'), '2026'),
  'admin',
  true
)
ON CONFLICT (id) DO NOTHING;

-- 2. Groups table (each group belongs to a specific teacher)
CREATE TABLE IF NOT EXISTS public.vn_groups (
  id TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL DEFAULT 'admin_main' REFERENCES public.vn_teachers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe migration for existing databases: attach all existing groups to admin_main
ALTER TABLE public.vn_groups
  ADD COLUMN IF NOT EXISTS teacher_id TEXT NOT NULL DEFAULT 'admin_main'
  REFERENCES public.vn_teachers(id) ON DELETE CASCADE;

-- 3. Students table (each student gets a unique 6-character parent_code and starts with 100 coins)
CREATE TABLE IF NOT EXISTS public.vn_students (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.vn_groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  parent_code TEXT NOT NULL UNIQUE,
  coins INTEGER NOT NULL DEFAULT 100 CHECK (coins >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe migration for existing databases: add coins column with default 100
ALTER TABLE public.vn_students
  ADD COLUMN IF NOT EXISTS coins INTEGER NOT NULL DEFAULT 100 CHECK (coins >= 0);

-- 4. Daily homework records table
CREATE TABLE IF NOT EXISTS public.vn_records (
  group_id TEXT NOT NULL REFERENCES public.vn_groups(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES public.vn_students(id) ON DELETE CASCADE,
  record_date DATE NOT NULL,
  status TEXT CHECK (status IN ('done', 'partial', 'missed', 'absent') OR status IS NULL),
  note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, record_date)
);

-- 5. Coin transaction logs table (manual +5/+10/+15/-5/-10/-15 & auto homework +5/-3/-5)
CREATE TABLE IF NOT EXISTS public.vn_coin_logs (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.vn_groups(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES public.vn_students(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL CHECK (delta <> 0 AND delta BETWEEN -50 AND 50),
  reason TEXT NOT NULL DEFAULT '',
  log_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe migration for existing databases: allow auto-coin deltas like -3
ALTER TABLE public.vn_coin_logs
  DROP CONSTRAINT IF EXISTS vn_coin_logs_delta_check;
ALTER TABLE public.vn_coin_logs
  ADD CONSTRAINT vn_coin_logs_delta_check CHECK (delta <> 0 AND delta BETWEEN -50 AND 50);

-- Indexes for fast parent & teacher queries
CREATE INDEX IF NOT EXISTS idx_vn_groups_teacher_id ON public.vn_groups(teacher_id);
CREATE INDEX IF NOT EXISTS idx_vn_students_group_id ON public.vn_students(group_id);
CREATE INDEX IF NOT EXISTS idx_vn_students_parent_code ON public.vn_students(parent_code);
CREATE INDEX IF NOT EXISTS idx_vn_records_group_date ON public.vn_records(group_id, record_date DESC);
CREATE INDEX IF NOT EXISTS idx_vn_coin_logs_student_created ON public.vn_coin_logs(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vn_coin_logs_group_date ON public.vn_coin_logs(group_id, log_date DESC);

-- Enable Row Level Security (no direct public writes allowed)
ALTER TABLE public.vn_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vn_teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vn_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vn_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vn_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vn_coin_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- Secure RPC 1: Parent / Student Portal (read-only by 6-char parent_code)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.vn_get_parent_portal(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student RECORD;
  v_records JSONB;
  v_coin_logs JSONB;
  v_leaderboard JSONB;
  v_group_avg_pct INTEGER := 0;
  v_group_avg_coins INTEGER := 100;
  v_group_top_coins INTEGER := 100;
  v_group_checked_days INTEGER := 0;
  v_done INTEGER := 0;
  v_partial INTEGER := 0;
  v_missed INTEGER := 0;
  v_absent INTEGER := 0;
  v_evaluated INTEGER := 0;
  v_pct INTEGER := 0;
  v_streak INTEGER := 0;
  v_rank INTEGER := 1;
  v_coin_rank INTEGER := 1;
  v_group_size INTEGER := 1;
  v_rec RECORD;
BEGIN
  SELECT s.id, s.name, s.parent_code, s.coins, s.group_id, g.name AS group_name
  INTO v_student
  FROM public.vn_students s
  JOIN public.vn_groups g ON g.id = s.group_id
  WHERE upper(s.parent_code) = upper(trim(p_code))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Kod topilmadi');
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(r.record_date, 'YYYY-MM-DD'),
        'status', r.status,
        'note', r.note
      ) ORDER BY r.record_date DESC
    ),
    '[]'::jsonb
  )
  INTO v_records
  FROM public.vn_records r
  WHERE r.student_id = v_student.id AND r.status IS NOT NULL;

  -- Compute counts and streak
  FOR v_rec IN
    SELECT status
    FROM public.vn_records
    WHERE student_id = v_student.id AND status IS NOT NULL
    ORDER BY record_date DESC
  LOOP
    IF v_rec.status = 'done' THEN
      v_done := v_done + 1;
    ELSIF v_rec.status = 'partial' THEN
      v_partial := v_partial + 1;
    ELSIF v_rec.status = 'missed' THEN
      v_missed := v_missed + 1;
    ELSIF v_rec.status = 'absent' THEN
      v_absent := v_absent + 1;
    END IF;
  END LOOP;

  -- Current consecutive 'done' streak (ignoring absent days)
  FOR v_rec IN
    SELECT status
    FROM public.vn_records
    WHERE student_id = v_student.id AND status IS NOT NULL AND status <> 'absent'
    ORDER BY record_date DESC
  LOOP
    IF v_rec.status = 'done' THEN
      v_streak := v_streak + 1;
    ELSE
      EXIT;
    END IF;
  END LOOP;

  v_evaluated := v_done + v_partial + v_missed;
  IF v_evaluated > 0 THEN
    v_pct := round((v_done::numeric / v_evaluated::numeric) * 100);
  END IF;

  -- Group leaderboard & aggregate stats (completion % and coins)
  WITH student_stats AS (
    SELECT
      s.id,
      s.name,
      COALESCE(s.coins, 100) AS coins,
      COALESCE(SUM(CASE WHEN r.status = 'done' THEN 1 ELSE 0 END), 0)::integer AS done_cnt,
      COALESCE(SUM(CASE WHEN r.status = 'partial' THEN 1 ELSE 0 END), 0)::integer AS partial_cnt,
      COALESCE(SUM(CASE WHEN r.status = 'missed' THEN 1 ELSE 0 END), 0)::integer AS missed_cnt,
      COALESCE(SUM(CASE WHEN r.status = 'absent' THEN 1 ELSE 0 END), 0)::integer AS absent_cnt,
      COALESCE(SUM(CASE WHEN r.status IN ('done','partial','missed') THEN 1 ELSE 0 END), 0)::integer AS eval_cnt
    FROM public.vn_students s
    LEFT JOIN public.vn_records r ON r.student_id = s.id
    WHERE s.group_id = v_student.group_id
    GROUP BY s.id, s.name, s.coins
  ),
  ranked AS (
    SELECT
      id,
      name,
      coins,
      done_cnt,
      partial_cnt,
      missed_cnt,
      absent_cnt,
      eval_cnt,
      CASE WHEN eval_cnt > 0 THEN round((done_cnt::numeric / eval_cnt::numeric) * 100)::integer ELSE 0 END AS pct,
      ROW_NUMBER() OVER (
        ORDER BY
          CASE WHEN eval_cnt > 0 THEN (done_cnt::numeric / eval_cnt::numeric) ELSE 0 END DESC,
          done_cnt DESC,
          name ASC,
          id ASC
      )::integer AS hw_rnk,
      ROW_NUMBER() OVER (ORDER BY coins DESC, name ASC, id ASC)::integer AS coin_rnk,
      COUNT(*) OVER ()::integer AS total_cnt
    FROM student_stats
  )
  SELECT
    (SELECT hw_rnk FROM ranked WHERE id = v_student.id),
    (SELECT coin_rnk FROM ranked WHERE id = v_student.id),
    COALESCE((SELECT MAX(total_cnt) FROM ranked), 1),
    COALESCE(round(AVG(pct))::integer, 0),
    COALESCE(round(AVG(coins))::integer, 100),
    COALESCE(MAX(coins), 100),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', id,
          'name', name,
          'coins', coins,
          'done', done_cnt,
          'partial', partial_cnt,
          'missed', missed_cnt,
          'absent', absent_cnt,
          'evaluated', eval_cnt,
          'pct', pct,
          'hw_rank', hw_rnk,
          'coin_rank', coin_rnk,
          'is_me', (id = v_student.id)
        ) ORDER BY coin_rnk ASC
      ),
      '[]'::jsonb
    )
  INTO
    v_rank,
    v_coin_rank,
    v_group_size,
    v_group_avg_pct,
    v_group_avg_coins,
    v_group_top_coins,
    v_leaderboard
  FROM ranked;

  SELECT COUNT(DISTINCT record_date)::integer
  INTO v_group_checked_days
  FROM public.vn_records
  WHERE group_id = v_student.group_id AND status IS NOT NULL;

  -- Recent coin logs (latest 50)
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', l.id,
        'delta', l.delta,
        'reason', l.reason,
        'date', to_char(l.log_date, 'YYYY-MM-DD'),
        'created_at', l.created_at
      )
    ),
    '[]'::jsonb
  )
  INTO v_coin_logs
  FROM (
    SELECT id, delta, reason, log_date, created_at
    FROM public.vn_coin_logs
    WHERE student_id = v_student.id
    ORDER BY created_at DESC, id DESC
    LIMIT 50
  ) l;

  RETURN jsonb_build_object(
    'ok', true,
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'group_name', v_student.group_name,
      'parent_code', v_student.parent_code,
      'coins', COALESCE(v_student.coins, 100)
    ),
    'stats', jsonb_build_object(
      'done', v_done,
      'partial', v_partial,
      'missed', v_missed,
      'absent', v_absent,
      'evaluated', v_evaluated,
      'pct', v_pct,
      'streak', v_streak,
      'rank', COALESCE(v_rank, 1),
      'coin_rank', COALESCE(v_coin_rank, 1),
      'coins', COALESCE(v_student.coins, 100),
      'group_size', COALESCE(v_group_size, 1)
    ),
    'group_stats', jsonb_build_object(
      'avg_pct', COALESCE(v_group_avg_pct, 0),
      'avg_coins', COALESCE(v_group_avg_coins, 100),
      'top_coins', COALESCE(v_group_top_coins, 100),
      'checked_days', COALESCE(v_group_checked_days, 0),
      'group_size', COALESCE(v_group_size, 1)
    ),
    'leaderboard', COALESCE(v_leaderboard, '[]'::jsonb),
    'records', v_records,
    'coin_logs', v_coin_logs
  );
END;
$$;

-- ============================================================================
-- Secure RPC 2: Teacher Load (multi-teacher: authenticates login + password)
-- ============================================================================
DROP FUNCTION IF EXISTS public.vn_teacher_load(TEXT);

CREATE OR REPLACE FUNCTION public.vn_teacher_load(
  p_pin TEXT,
  p_login TEXT DEFAULT 'admin'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_teacher RECORD;
  v_login_clean TEXT;
  v_groups JSONB;
  v_records JSONB;
  v_coin_logs JSONB;
BEGIN
  v_login_clean := lower(trim(COALESCE(NULLIF(p_login, ''), 'admin')));

  SELECT id, name, login, role, is_active
  INTO v_teacher
  FROM public.vn_teachers
  WHERE lower(login) = v_login_clean
    AND password = trim(COALESCE(p_pin, ''))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Login yoki parol noto''g''ri');
  END IF;

  IF NOT v_teacher.is_active THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ushbu ustoz akkounti vaqtincha bloklangan');
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', g.id,
        'name', g.name,
        'students', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', s.id,
                'name', s.name,
                'parentCode', s.parent_code,
                'coins', COALESCE(s.coins, 100)
              ) ORDER BY s.sort_order ASC, s.created_at ASC
            )
            FROM public.vn_students s
            WHERE s.group_id = g.id
          ),
          '[]'::jsonb
        )
      ) ORDER BY g.sort_order ASC, g.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_groups
  FROM public.vn_groups g
  WHERE g.teacher_id = v_teacher.id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'group_id', r.group_id,
        'student_id', r.student_id,
        'record_date', to_char(r.record_date, 'YYYY-MM-DD'),
        'status', r.status,
        'note', r.note
      )
    ),
    '[]'::jsonb
  )
  INTO v_records
  FROM public.vn_records r
  JOIN public.vn_groups g ON g.id = r.group_id
  WHERE g.teacher_id = v_teacher.id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', l.id,
        'group_id', l.group_id,
        'student_id', l.student_id,
        'delta', l.delta,
        'reason', l.reason,
        'log_date', to_char(l.log_date, 'YYYY-MM-DD'),
        'created_at', l.created_at
      ) ORDER BY l.created_at DESC, l.id DESC
    ),
    '[]'::jsonb
  )
  INTO v_coin_logs
  FROM (
    SELECT cl.id, cl.group_id, cl.student_id, cl.delta, cl.reason, cl.log_date, cl.created_at
    FROM public.vn_coin_logs cl
    JOIN public.vn_groups g ON g.id = cl.group_id
    WHERE g.teacher_id = v_teacher.id
    ORDER BY cl.created_at DESC, cl.id DESC
    LIMIT 1000
  ) l;

  RETURN jsonb_build_object(
    'ok', true,
    'teacher', jsonb_build_object(
      'id', v_teacher.id,
      'name', v_teacher.name,
      'login', v_teacher.login,
      'role', v_teacher.role
    ),
    'groups', v_groups,
    'records', v_records,
    'coin_logs', v_coin_logs
  );
END;
$$;

-- ============================================================================
-- Secure RPC 3: Teacher Sync (strictly isolated to the authenticated teacher)
-- ============================================================================
DROP FUNCTION IF EXISTS public.vn_teacher_sync(TEXT, JSONB, JSONB);
DROP FUNCTION IF EXISTS public.vn_teacher_sync(TEXT, JSONB, JSONB, JSONB);

CREATE OR REPLACE FUNCTION public.vn_teacher_sync(
  p_pin TEXT,
  p_groups JSONB,
  p_records JSONB,
  p_coin_logs JSONB DEFAULT '[]'::jsonb,
  p_login TEXT DEFAULT 'admin'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_teacher RECORD;
  v_login_clean TEXT;
  v_grp JSONB;
  v_st JSONB;
  v_rec JSONB;
  v_log JSONB;
  v_g_idx INTEGER := 0;
  v_s_idx INTEGER := 0;
  v_group_ids TEXT[] := '{}';
  v_student_ids TEXT[] := '{}';
  v_log_ids TEXT[] := '{}';
BEGIN
  v_login_clean := lower(trim(COALESCE(NULLIF(p_login, ''), 'admin')));

  SELECT id, is_active
  INTO v_teacher
  FROM public.vn_teachers
  WHERE lower(login) = v_login_clean
    AND password = trim(COALESCE(p_pin, ''))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Login yoki parol noto''g''ri');
  END IF;

  IF NOT v_teacher.is_active THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Akkount bloklangan');
  END IF;

  -- Upsert groups and students ONLY for this teacher
  FOR v_grp IN SELECT * FROM jsonb_array_elements(COALESCE(p_groups, '[]'::jsonb))
  LOOP
    -- Prevent hijacking a group owned by another teacher
    IF EXISTS (
      SELECT 1 FROM public.vn_groups
      WHERE id = (v_grp->>'id') AND teacher_id <> v_teacher.id
    ) THEN
      CONTINUE;
    END IF;

    v_group_ids := array_append(v_group_ids, v_grp->>'id');
    INSERT INTO public.vn_groups (id, teacher_id, name, sort_order)
    VALUES (v_grp->>'id', v_teacher.id, v_grp->>'name', v_g_idx)
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      sort_order = EXCLUDED.sort_order
    WHERE public.vn_groups.teacher_id = v_teacher.id;

    v_s_idx := 0;
    FOR v_st IN SELECT * FROM jsonb_array_elements(COALESCE(v_grp->'students', '[]'::jsonb))
    LOOP
      v_student_ids := array_append(v_student_ids, v_st->>'id');
      INSERT INTO public.vn_students (id, group_id, name, parent_code, coins, sort_order)
      VALUES (
        v_st->>'id',
        v_grp->>'id',
        v_st->>'name',
        COALESCE(NULLIF(v_st->>'parentCode', ''), upper(substr(md5(v_st->>'id'), 1, 6))),
        GREATEST(0, COALESCE((v_st->>'coins')::integer, 100)),
        v_s_idx
      )
      ON CONFLICT (id) DO UPDATE SET
        group_id = EXCLUDED.group_id,
        name = EXCLUDED.name,
        parent_code = EXCLUDED.parent_code,
        coins = EXCLUDED.coins,
        sort_order = EXCLUDED.sort_order;
      v_s_idx := v_s_idx + 1;
    END LOOP;

    v_g_idx := v_g_idx + 1;
  END LOOP;

  -- Remove deleted students & groups ONLY belonging to this teacher
  DELETE FROM public.vn_students
  WHERE group_id IN (SELECT id FROM public.vn_groups WHERE teacher_id = v_teacher.id)
    AND NOT (id = ANY(v_student_ids));

  DELETE FROM public.vn_groups
  WHERE teacher_id = v_teacher.id
    AND NOT (id = ANY(v_group_ids));

  -- Upsert homework records ONLY for this teacher's groups & students
  FOR v_rec IN SELECT * FROM jsonb_array_elements(COALESCE(p_records, '[]'::jsonb))
  LOOP
    IF (v_rec->>'student_id') = ANY(v_student_ids) AND (v_rec->>'group_id') = ANY(v_group_ids) THEN
      INSERT INTO public.vn_records (group_id, student_id, record_date, status, note, updated_at)
      VALUES (
        v_rec->>'group_id',
        v_rec->>'student_id',
        (v_rec->>'record_date')::date,
        NULLIF(v_rec->>'status', ''),
        COALESCE(v_rec->>'note', ''),
        now()
      )
      ON CONFLICT (student_id, record_date) DO UPDATE SET
        group_id = EXCLUDED.group_id,
        status = EXCLUDED.status,
        note = EXCLUDED.note,
        updated_at = now();
    END IF;
  END LOOP;

  -- Upsert coin transaction logs & remove deleted logs ONLY for this teacher
  FOR v_log IN SELECT * FROM jsonb_array_elements(COALESCE(p_coin_logs, '[]'::jsonb))
  LOOP
    IF (v_log->>'student_id') = ANY(v_student_ids)
       AND (v_log->>'group_id') = ANY(v_group_ids)
       AND COALESCE((v_log->>'delta')::integer, 0) <> 0
       AND COALESCE((v_log->>'delta')::integer, 0) BETWEEN -50 AND 50 THEN
      v_log_ids := array_append(v_log_ids, v_log->>'id');
      INSERT INTO public.vn_coin_logs (id, group_id, student_id, delta, reason, log_date, created_at)
      VALUES (
        v_log->>'id',
        v_log->>'group_id',
        v_log->>'student_id',
        (v_log->>'delta')::integer,
        COALESCE(v_log->>'reason', ''),
        COALESCE((v_log->>'log_date')::date, CURRENT_DATE),
        COALESCE((v_log->>'created_at')::timestamptz, now())
      )
      ON CONFLICT (id) DO UPDATE SET
        delta = EXCLUDED.delta,
        reason = EXCLUDED.reason,
        log_date = EXCLUDED.log_date,
        created_at = EXCLUDED.created_at;
    END IF;
  END LOOP;

  DELETE FROM public.vn_coin_logs
  WHERE group_id IN (SELECT id FROM public.vn_groups WHERE teacher_id = v_teacher.id)
    AND NOT (id = ANY(v_log_ids));

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ============================================================================
-- Secure RPC 4: Change Teacher Password / PIN
-- ============================================================================
DROP FUNCTION IF EXISTS public.vn_change_pin(TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.vn_change_pin(
  p_old_pin TEXT,
  p_new_pin TEXT,
  p_login TEXT DEFAULT 'admin'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_teacher RECORD;
  v_login_clean TEXT;
BEGIN
  v_login_clean := lower(trim(COALESCE(NULLIF(p_login, ''), 'admin')));

  SELECT id INTO v_teacher
  FROM public.vn_teachers
  WHERE lower(login) = v_login_clean AND password = trim(COALESCE(p_old_pin, ''))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Eski parol noto''g''ri');
  END IF;

  IF length(trim(COALESCE(p_new_pin, ''))) < 4 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yangi parol kamida 4 belgi bo''lsin');
  END IF;

  UPDATE public.vn_teachers
  SET password = trim(p_new_pin)
  WHERE id = v_teacher.id;

  IF v_teacher.id = 'admin_main' THEN
    UPDATE public.vn_settings
    SET value = trim(p_new_pin), updated_at = now()
    WHERE key = 'teacher_pin';
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ============================================================================
-- Secure RPC 5: Admin — List All Teachers (with group & student counts)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.vn_admin_list_teachers(
  p_admin_login TEXT,
  p_admin_password TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin RECORD;
  v_teachers JSONB;
BEGIN
  SELECT id INTO v_admin
  FROM public.vn_teachers
  WHERE lower(login) = lower(trim(COALESCE(p_admin_login, '')))
    AND password = trim(COALESCE(p_admin_password, ''))
    AND role = 'admin'
    AND is_active = true
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Admin huquqi talab qilinadi');
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'name', t.name,
        'login', t.login,
        'password', t.password,
        'role', t.role,
        'is_active', t.is_active,
        'created_at', t.created_at,
        'group_count', (SELECT COUNT(*)::integer FROM public.vn_groups g WHERE g.teacher_id = t.id),
        'student_count', (
          SELECT COUNT(*)::integer
          FROM public.vn_students s
          JOIN public.vn_groups g ON g.id = s.group_id
          WHERE g.teacher_id = t.id
        )
      ) ORDER BY (CASE WHEN t.role = 'admin' THEN 0 ELSE 1 END), t.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_teachers
  FROM public.vn_teachers t;

  RETURN jsonb_build_object('ok', true, 'teachers', v_teachers);
END;
$$;

-- ============================================================================
-- Secure RPC 6: Admin — Create or Update Teacher Account
-- ============================================================================
CREATE OR REPLACE FUNCTION public.vn_admin_upsert_teacher(
  p_admin_login TEXT,
  p_admin_password TEXT,
  p_id TEXT,
  p_name TEXT,
  p_login TEXT,
  p_password TEXT,
  p_is_active BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin RECORD;
  v_clean_id TEXT;
  v_clean_name TEXT;
  v_clean_login TEXT;
  v_clean_pass TEXT;
  v_existing_role TEXT;
BEGIN
  SELECT id INTO v_admin
  FROM public.vn_teachers
  WHERE lower(login) = lower(trim(COALESCE(p_admin_login, '')))
    AND password = trim(COALESCE(p_admin_password, ''))
    AND role = 'admin'
    AND is_active = true
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Admin huquqi talab qilinadi');
  END IF;

  v_clean_id := COALESCE(NULLIF(trim(p_id), ''), 'tch_' || substr(md5(random()::text || clock_timestamp()::text), 1, 10));
  v_clean_name := trim(COALESCE(p_name, ''));
  v_clean_login := lower(trim(COALESCE(p_login, '')));
  v_clean_pass := trim(COALESCE(p_password, ''));

  IF length(v_clean_name) < 2 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ustoz ismini kiriting');
  END IF;
  IF length(v_clean_login) < 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Login kamida 3 ta belgi bo''lsin');
  END IF;
  IF length(v_clean_pass) < 4 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Parol kamida 4 ta belgi bo''lsin');
  END IF;

  -- Check unique login
  IF EXISTS (
    SELECT 1 FROM public.vn_teachers
    WHERE lower(login) = v_clean_login AND id <> v_clean_id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Bu login band. Boshqa login tanlang');
  END IF;

  SELECT role INTO v_existing_role FROM public.vn_teachers WHERE id = v_clean_id;

  INSERT INTO public.vn_teachers (id, name, login, password, role, is_active)
  VALUES (
    v_clean_id,
    v_clean_name,
    v_clean_login,
    v_clean_pass,
    COALESCE(v_existing_role, 'teacher'),
    CASE WHEN v_clean_id = 'admin_main' THEN true ELSE COALESCE(p_is_active, true) END
  )
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    login = EXCLUDED.login,
    password = EXCLUDED.password,
    is_active = CASE WHEN public.vn_teachers.id = 'admin_main' THEN true ELSE EXCLUDED.is_active END;

  RETURN jsonb_build_object(
    'ok', true,
    'teacher', jsonb_build_object(
      'id', v_clean_id,
      'name', v_clean_name,
      'login', v_clean_login,
      'password', v_clean_pass,
      'role', COALESCE(v_existing_role, 'teacher'),
      'is_active', CASE WHEN v_clean_id = 'admin_main' THEN true ELSE COALESCE(p_is_active, true) END
    )
  );
END;
$$;

-- ============================================================================
-- Secure RPC 7: Admin — Delete Teacher Account
-- ============================================================================
CREATE OR REPLACE FUNCTION public.vn_admin_delete_teacher(
  p_admin_login TEXT,
  p_admin_password TEXT,
  p_teacher_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin RECORD;
BEGIN
  SELECT id INTO v_admin
  FROM public.vn_teachers
  WHERE lower(login) = lower(trim(COALESCE(p_admin_login, '')))
    AND password = trim(COALESCE(p_admin_password, ''))
    AND role = 'admin'
    AND is_active = true
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Admin huquqi talab qilinadi');
  END IF;

  IF p_teacher_id = 'admin_main' OR p_teacher_id = v_admin.id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Asosiy admin akkountini o''chirib bo''lmaydi');
  END IF;

  DELETE FROM public.vn_teachers WHERE id = p_teacher_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Allow anonymous Mini App clients to call ONLY these safe RPCs
GRANT EXECUTE ON FUNCTION public.vn_get_parent_portal(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vn_teacher_load(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vn_teacher_sync(TEXT, JSONB, JSONB, JSONB, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vn_change_pin(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vn_admin_list_teachers(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vn_admin_upsert_teacher(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vn_admin_delete_teacher(TEXT, TEXT, TEXT) TO anon, authenticated;
