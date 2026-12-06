-- Sample data. Run with: npm run seed (in the server folder)
DO $$
DECLARE web INT; adm INT; auth INT; inv INT; stock INT; rep INT; t INT;
BEGIN
  INSERT INTO applications (name) VALUES ('Web Portal') RETURNING id INTO web;
  INSERT INTO applications (name) VALUES ('Admin Console') RETURNING id INTO adm;
  INSERT INTO modules (application_id, name) VALUES (web,'Authentication') RETURNING id INTO auth;
  INSERT INTO modules (application_id, name) VALUES (web,'Inventory') RETURNING id INTO inv;
  INSERT INTO modules (application_id, parent_id, name) VALUES (web,inv,'Stock') RETURNING id INTO stock;
  INSERT INTO modules (application_id, name) VALUES (adm,'Reports') RETURNING id INTO rep;

  INSERT INTO test_cases (application_id,module_id,description,expected_result,status) VALUES
    (web,auth,E'Valid user can log in\nUse a normal user account','Dashboard is shown','Reviewed') RETURNING id INTO t;
  INSERT INTO test_steps (test_case_id,position,action,expected) VALUES
    (t,1,'Open the Login page',''),(t,2,'Enter valid credentials and click Sign in','Dashboard opens');
  INSERT INTO test_cases (application_id,module_id,description,expected_result,status) VALUES
    (web,auth,'Wrong password is rejected','Error message, user stays on Login','Reviewed') RETURNING id INTO t;
  INSERT INTO test_steps (test_case_id,position,action,expected) VALUES (t,1,'Enter a wrong password and click Sign in','Error message is shown');
  INSERT INTO test_cases (application_id,module_id,description,expected_result,status) VALUES
    (web,inv,'Add a new inventory item','Item appears in the grid','Reviewed') RETURNING id INTO t;
  INSERT INTO test_steps (test_case_id,position,action,expected) VALUES
    (t,1,'Click Add New',''),(t,2,'Fill the fields and click Save','Item appears in the grid');
  INSERT INTO test_cases (application_id,module_id,description,expected_result,status) VALUES
    (web,stock,'Stock count updates after an item is added','Count goes up by one','In Review');
  INSERT INTO test_cases (application_id,module_id,description,expected_result,status) VALUES
    (web,NULL,'Application opens on the home page','Home page is shown','Draft');
  INSERT INTO test_cases (application_id,module_id,description,expected_result,status) VALUES
    (adm,rep,'Export report as CSV','CSV file downloads','Draft');
END $$;
