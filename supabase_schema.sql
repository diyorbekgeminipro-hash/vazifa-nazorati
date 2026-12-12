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

-- 2. Groups table
CREATE TABLE IF NOT EXISTS public.vn_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Students table (each student gets a unique 6-character parent_code)
CREATE TABLE IF NOT EXISTS public.vn_students (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.vn_groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  parent_code TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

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

-- Indexes for fast parent & teacher queries
CREATE INDEX IF NOT EXISTS idx_vn_students_group_id ON public.vn_students(group_id);
CREATE INDEX IF NOT EXISTS idx_vn_students_parent_code ON public.vn_students(parent_code);
CREATE INDEX IF NOT EXISTS idx_vn_records_group_date ON public.vn_records(group_id, record_date DESC);

-- Enable Row Level Security (no direct public writes allowed)
ALTER TABLE public.vn_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vn_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vn_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vn_records ENABLE ROW LEVEL SECURITY;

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
  v_done INTEGER := 0;
  v_partial INTEGER := 0;
  v_missed INTEGER := 0;
  v_absent INTEGER := 0;
  v_evaluated INTEGER := 0;
  v_pct INTEGER := 0;
  v_streak INTEGER := 0;
  v_rank INTEGER := 1;
  v_group_size INTEGER := 1;
  v_rec RECORD;
BEGIN
  SELECT s.id, s.name, s.parent_code, s.group_id, g.name AS group_name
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

  -- Group rank by completion %
  WITH stats AS (
    SELECT
      s.id,
      COALESCE(SUM(CASE WHEN r.status = 'done' THEN 1 ELSE 0 END), 0) AS done_cnt,
      COALESCE(SUM(CASE WHEN r.status IN ('done','partial','missed') THEN 1 ELSE 0 END), 0) AS eval_cnt
    FROM public.vn_students s
    LEFT JOIN public.vn_records r ON r.student_id = s.id
    WHERE s.group_id = v_student.group_id
    GROUP BY s.id
  ),
  ranked AS (
    SELECT
      id,
      ROW_NUMBER() OVER (
        ORDER BY
          CASE WHEN eval_cnt > 0 THEN (done_cnt::numeric / eval_cnt::numeric) ELSE 0 END DESC,
          done_cnt DESC,
          id ASC
      ) AS rnk,
      COUNT(*) OVER () AS total_cnt
    FROM stats
  )
  SELECT rnk, total_cnt INTO v_rank, v_group_size
  FROM ranked
  WHERE id = v_student.id;

  RETURN jsonb_build_object(
    'ok', true,
    'student', jsonb_build_object(
      'id', v_student.id,
      'name', v_student.name,
      'group_name', v_student.group_name,
      'parent_code', v_student.parent_code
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
      'group_size', COALESCE(v_group_size, 1)
    ),
    'records', v_records
  );
END;
$$;

-- ============================================================================
-- Secure RPC 2: Teacher Load (requires valid teacher PIN)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.vn_teacher_load(p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pin TEXT;
  v_groups JSONB;
  v_records JSONB;
BEGIN
  SELECT value INTO v_pin FROM public.vn_settings WHERE key = 'teacher_pin';
  IF v_pin IS NULL OR trim(p_pin) <> v_pin THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PIN kod noto''g''ri');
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
                'parentCode', s.parent_code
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
  FROM public.vn_groups g;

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
  FROM public.vn_records r;

  RETURN jsonb_build_object(
    'ok', true,
    'groups', v_groups,
    'records', v_records
  );
END;
$$;

-- ============================================================================
-- Secure RPC 3: Teacher Sync (requires valid teacher PIN)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.vn_teacher_sync(
  p_pin TEXT,
  p_groups JSONB,
  p_records JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pin TEXT;
  v_grp JSONB;
  v_st JSONB;
  v_rec JSONB;
  v_g_idx INTEGER := 0;
  v_s_idx INTEGER := 0;
  v_group_ids TEXT[] := '{}';
  v_student_ids TEXT[] := '{}';
BEGIN
  SELECT value INTO v_pin FROM public.vn_settings WHERE key = 'teacher_pin';
  IF v_pin IS NULL OR trim(p_pin) <> v_pin THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PIN kod noto''g''ri');
  END IF;

  -- Upsert groups and students
  FOR v_grp IN SELECT * FROM jsonb_array_elements(COALESCE(p_groups, '[]'::jsonb))
  LOOP
    v_group_ids := array_append(v_group_ids, v_grp->>'id');
    INSERT INTO public.vn_groups (id, name, sort_order)
    VALUES (v_grp->>'id', v_grp->>'name', v_g_idx)
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, sort_order = EXCLUDED.sort_order;

    v_s_idx := 0;
    FOR v_st IN SELECT * FROM jsonb_array_elements(COALESCE(v_grp->'students', '[]'::jsonb))
    LOOP
      v_student_ids := array_append(v_student_ids, v_st->>'id');
      INSERT INTO public.vn_students (id, group_id, name, parent_code, sort_order)
      VALUES (
        v_st->>'id',
        v_grp->>'id',
        v_st->>'name',
        COALESCE(NULLIF(v_st->>'parentCode', ''), upper(substr(md5(v_st->>'id'), 1, 6))),
        v_s_idx
      )
      ON CONFLICT (id) DO UPDATE SET
        group_id = EXCLUDED.group_id,
        name = EXCLUDED.name,
        parent_code = EXCLUDED.parent_code,
        sort_order = EXCLUDED.sort_order;
      v_s_idx := v_s_idx + 1;
    END LOOP;

    v_g_idx := v_g_idx + 1;
  END LOOP;

  -- Remove deleted students & groups
  DELETE FROM public.vn_students WHERE NOT (id = ANY(v_student_ids));
  DELETE FROM public.vn_groups WHERE NOT (id = ANY(v_group_ids));

  -- Upsert homework records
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

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ============================================================================
-- Secure RPC 4: Change Teacher PIN
-- ============================================================================
CREATE OR REPLACE FUNCTION public.vn_change_pin(p_old_pin TEXT, p_new_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pin TEXT;
BEGIN
  SELECT value INTO v_pin FROM public.vn_settings WHERE key = 'teacher_pin';
  IF v_pin IS NULL OR trim(p_old_pin) <> v_pin THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Eski PIN noto''g''ri');
  END IF;
  IF length(trim(p_new_pin)) < 4 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Yangi PIN kamida 4 belgi bo''lsin');
  END IF;
  UPDATE public.vn_settings SET value = trim(p_new_pin), updated_at = now() WHERE key = 'teacher_pin';
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Allow anonymous Mini App clients to call ONLY these 4 safe RPCs
GRANT EXECUTE ON FUNCTION public.vn_get_parent_portal(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vn_teacher_load(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vn_teacher_sync(TEXT, JSONB, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vn_change_pin(TEXT, TEXT) TO anon, authenticated;
