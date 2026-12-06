-- TestDeck v0.2 schema. Applied automatically by the server on start.
CREATE FUNCTION app_user() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT coalesce(nullif(current_setting('app.user', true), ''), 'system') $$;

CREATE TABLE review_statuses (name TEXT PRIMARY KEY, sort INT NOT NULL);
INSERT INTO review_statuses VALUES ('Draft',1),('In Review',2),('Reviewed',3);
CREATE TABLE run_statuses (name TEXT PRIMARY KEY, sort INT NOT NULL);
INSERT INTO run_statuses VALUES ('Not Run',1),('Running',2),('Pass',3),('Fail',4),('Blocked',5);
CREATE TABLE roles (name TEXT PRIMARY KEY, label TEXT NOT NULL);
INSERT INTO roles VALUES ('admin','Admin'),('creator','Create'),('sprinter','Sprints'),('executor','Execute'),('readonly','Read only');

CREATE TABLE users (
  userid TEXT PRIMARY KEY,
  role TEXT NOT NULL REFERENCES roles(name),
  last_login TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO settings VALUES ('company_name','TestDeck');

CREATE TABLE applications (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL CHECK (btrim(name) <> ''),
  created_by TEXT NOT NULL DEFAULT app_user(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX applications_name_uq ON applications (lower(name));

-- Modules nest to any depth: parent_id = NULL is a module, otherwise a sub module.
CREATE TABLE modules (
  id SERIAL PRIMARY KEY,
  application_id INT NOT NULL REFERENCES applications(id),
  parent_id INT,
  name TEXT NOT NULL CHECK (btrim(name) <> ''),
  created_by TEXT NOT NULL DEFAULT app_user(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, application_id),
  FOREIGN KEY (parent_id, application_id) REFERENCES modules (id, application_id)
);
CREATE UNIQUE INDEX modules_name_uq ON modules (application_id, coalesce(parent_id, 0), lower(name));

-- A test case sits on an application, optionally on a module or sub module.
CREATE TABLE test_cases (
  id SERIAL PRIMARY KEY,
  tc_code TEXT GENERATED ALWAYS AS ('TC-' || lpad(id::text, 4, '0')) STORED,
  application_id INT NOT NULL REFERENCES applications(id),
  module_id INT,
  description TEXT NOT NULL,
  expected_result TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Draft' REFERENCES review_statuses(name),
  created_by TEXT NOT NULL DEFAULT app_user(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (module_id, application_id) REFERENCES modules (id, application_id)
);
CREATE INDEX test_cases_app_idx ON test_cases (application_id, module_id);

CREATE TABLE test_steps (
  id SERIAL PRIMARY KEY,
  test_case_id INT NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
  position INT NOT NULL,
  action TEXT NOT NULL DEFAULT '',
  expected TEXT NOT NULL DEFAULT ''
);
CREATE INDEX test_steps_tc_idx ON test_steps (test_case_id);

CREATE TABLE sprints (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (btrim(name) <> ''),
  created_by TEXT NOT NULL DEFAULT app_user(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE sprint_test_cases (
  sprint_id INT NOT NULL REFERENCES sprints(id) ON DELETE CASCADE,
  test_case_id INT NOT NULL REFERENCES test_cases(id),
  PRIMARY KEY (sprint_id, test_case_id)
);
CREATE TABLE cycles (
  id SERIAL PRIMARY KEY,
  sprint_id INT NOT NULL REFERENCES sprints(id) ON DELETE CASCADE,
  cycle_no INT NOT NULL,
  created_by TEXT NOT NULL DEFAULT app_user(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sprint_id, cycle_no)
);
CREATE TABLE results (
  id SERIAL PRIMARY KEY,
  cycle_id INT NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
  test_case_id INT NOT NULL REFERENCES test_cases(id),
  status TEXT NOT NULL DEFAULT 'Not Run' REFERENCES run_statuses(name),
  actual_result TEXT NOT NULL DEFAULT '',
  executed_by TEXT NOT NULL DEFAULT '',
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  UNIQUE (cycle_id, test_case_id)
);
CREATE TABLE result_steps (
  id SERIAL PRIMARY KEY,
  result_id INT NOT NULL REFERENCES results(id) ON DELETE CASCADE,
  test_step_id INT NOT NULL REFERENCES test_steps(id) ON DELETE CASCADE,
  actual TEXT NOT NULL DEFAULT '',
  UNIQUE (result_id, test_step_id)
);

-- One owner per file: a test case, a test step (expected screenshot),
-- a result or a result step (actual screenshot).
CREATE TABLE attachments (
  id SERIAL PRIMARY KEY,
  test_case_id INT REFERENCES test_cases(id) ON DELETE CASCADE,
  test_step_id INT REFERENCES test_steps(id) ON DELETE CASCADE,
  result_id INT REFERENCES results(id) ON DELETE CASCADE,
  result_step_id INT REFERENCES result_steps(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INT NOT NULL,
  created_by TEXT NOT NULL DEFAULT app_user(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(test_case_id, test_step_id, result_id, result_step_id) = 1)
);

-- Audit: every table above gets <table>_audit (test_cases -> test_cases_audit),
-- filled by a trigger with the old and new row and the logged-in user id.
CREATE FUNCTION audit_row() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('INSERT INTO %I (action,row_id,changed_by,old_row,new_row) VALUES ($1,$2,$3,$4,$5)', TG_TABLE_NAME || '_audit')
  USING TG_OP,
        CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ->> TG_ARGV[0] ELSE to_jsonb(NEW) ->> TG_ARGV[0] END,
        app_user(),
        CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
        CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
  RETURN NULL;
END $$;

DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('review_statuses','name'),('run_statuses','name'),('roles','name'),('users','userid'),('settings','key'),
    ('applications','id'),('modules','id'),('test_cases','id'),('test_steps','id'),('sprints','id'),
    ('sprint_test_cases',''),('cycles','id'),('results','id'),('result_steps','id'),('attachments','id')
  ) v(tbl, pk) LOOP
    EXECUTE format('CREATE TABLE %I (audit_id BIGSERIAL PRIMARY KEY, action TEXT NOT NULL, row_id TEXT, changed_by TEXT NOT NULL, changed_at TIMESTAMPTZ NOT NULL DEFAULT now(), old_row JSONB, new_row JSONB)', t.tbl || '_audit');
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_row(%L)', t.tbl || '_audit_trg', t.tbl, t.pk);
  END LOOP;
END $$;
