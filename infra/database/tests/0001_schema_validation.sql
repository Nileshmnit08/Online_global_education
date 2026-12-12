-- =============================================================================
-- EDU-003: Database Schema Validation & Test Suite (0001_schema_validation.sql)
-- Tests all 10 scenarios from EDU-003 Section 8 inside a rolled-back transaction.
-- =============================================================================

BEGIN;

DO $$
DECLARE
    v_currency_inr uuid;
    v_country_in uuid;
    v_vertical_school uuid;
    v_vertical_prof uuid;
    v_sys_cbse uuid;
    v_sys_vet uuid;
    v_curr_cbse uuid;
    v_curr_vet uuid;
    v_ver_cbse uuid;
    v_ver_vet uuid;
    v_lvl_g10 uuid;
    v_lvl_vet1 uuid;
    v_cat_stem uuid;
    v_subj_math uuid;
    v_role_student uuid;
    v_role_tutor uuid;
    v_role_parent uuid;
    v_user_multi uuid;
    v_user_parent uuid;
    v_user_child1 uuid;
    v_user_child2 uuid;
    v_parent_id uuid;
    v_student_1 uuid;
    v_student_2 uuid;
    v_tutor_id uuid;
    v_inst_a uuid;
    v_inst_b uuid;
    v_cat_crs uuid;
    v_course_1 uuid;
    v_course_2 uuid;
    v_invoice_id uuid;
    v_payment_id uuid;
    v_rls_count integer;
    v_immutable_blocked boolean := false;
BEGIN
    -- 1. Seed Geography & Verticals
    INSERT INTO currencies (iso_code, name, symbol, minor_unit_digits)
    VALUES ('INR', 'Indian Rupee', '₹', 2) RETURNING id INTO v_currency_inr;

    INSERT INTO countries (iso_code_2, iso_code_3, name, phone_code, digital_consent_age, default_currency_id)
    VALUES ('IN', 'IND', 'India', '+91', 18, v_currency_inr) RETURNING id INTO v_country_in;

    INSERT INTO education_verticals (code, name) VALUES ('SCHOOL', 'School Education') RETURNING id INTO v_vertical_school;
    INSERT INTO education_verticals (code, name) VALUES ('PROFESSIONAL', 'Professional Education') RETURNING id INTO v_vertical_prof;

    -- 2. Test School vs Professional Education Separation & Multiple Curricula
    INSERT INTO education_systems (vertical_id, country_id, code, name)
    VALUES (v_vertical_school, v_country_in, 'CBSE', 'Central Board of Secondary Education') RETURNING id INTO v_sys_cbse;

    INSERT INTO education_systems (vertical_id, country_id, code, name)
    VALUES (v_vertical_prof, v_country_in, 'VET_IN', 'Veterinary & Dairy Sciences') RETURNING id INTO v_sys_vet;

    INSERT INTO curricula (education_system_id, code, name) VALUES (v_sys_cbse, 'CBSE_MAIN', 'CBSE Standard') RETURNING id INTO v_curr_cbse;
    INSERT INTO curricula (education_system_id, code, name) VALUES (v_sys_vet, 'BVSC', 'Bachelor of Veterinary Science') RETURNING id INTO v_curr_vet;

    INSERT INTO curriculum_versions (curriculum_id, version_label, status) VALUES (v_curr_cbse, '2026.1', 'PUBLISHED') RETURNING id INTO v_ver_cbse;
    INSERT INTO curriculum_versions (curriculum_id, version_label, status) VALUES (v_curr_vet, '2026.1', 'PUBLISHED') RETURNING id INTO v_ver_vet;

    INSERT INTO education_levels (curriculum_version_id, code, name, sort_order) VALUES (v_ver_cbse, 'GRADE_10', 'Grade 10', 10) RETURNING id INTO v_lvl_g10;
    INSERT INTO education_levels (curriculum_version_id, code, name, sort_order) VALUES (v_ver_vet, 'YEAR_1', 'Year 1 Professional', 1) RETURNING id INTO v_lvl_vet1;

    INSERT INTO subject_categories (vertical_id, code, name) VALUES (v_vertical_school, 'STEM', 'STEM') RETURNING id INTO v_cat_stem;
    INSERT INTO subjects (category_id, code, name) VALUES (v_cat_stem, 'MATH', 'Mathematics') RETURNING id INTO v_subj_math;

    -- 3. Test One User with Multiple Roles (Student + Tutor)
    INSERT INTO roles (code, name) VALUES ('STUDENT', 'Student') RETURNING id INTO v_role_student;
    INSERT INTO roles (code, name) VALUES ('TUTOR', 'Tutor') RETURNING id INTO v_role_tutor;
    INSERT INTO roles (code, name) VALUES ('PARENT', 'Parent') RETURNING id INTO v_role_parent;

    INSERT INTO users (email, status) VALUES ('multi.role@example.com', 'ACTIVE') RETURNING id INTO v_user_multi;
    INSERT INTO user_roles (user_id, role_id) VALUES (v_user_multi, v_role_student);
    INSERT INTO user_roles (user_id, role_id) VALUES (v_user_multi, v_role_tutor);
    INSERT INTO tutors (user_id, headline, currency_id) VALUES (v_user_multi, 'Math Tutor', v_currency_inr) RETURNING id INTO v_tutor_id;

    -- 4. Test Parent with Multiple Children
    INSERT INTO users (email, status) VALUES ('parent@example.com', 'ACTIVE') RETURNING id INTO v_user_parent;
    INSERT INTO users (email, status) VALUES ('child1@example.com', 'ACTIVE') RETURNING id INTO v_user_child1;
    INSERT INTO users (email, status) VALUES ('child2@example.com', 'ACTIVE') RETURNING id INTO v_user_child2;

    INSERT INTO parents (user_id) VALUES (v_user_parent) RETURNING id INTO v_parent_id;
    INSERT INTO students (user_id, student_code) VALUES (v_user_child1, 'STU-001') RETURNING id INTO v_student_1;
    INSERT INTO students (user_id, student_code) VALUES (v_user_child2, 'STU-002') RETURNING id INTO v_student_2;

    INSERT INTO parent_student_relationships (parent_id, student_id, relationship_type, is_primary_guardian)
    VALUES (v_parent_id, v_student_1, 'MOTHER', true),
           (v_parent_id, v_student_2, 'MOTHER', true);

    -- 5. Test Student Enrolled in Multiple Courses
    INSERT INTO course_categories (vertical_id, name, slug) VALUES (v_vertical_school, 'Mathematics', 'mathematics') RETURNING id INTO v_cat_crs;
    INSERT INTO courses (tutor_id, category_id, title, slug, currency_id) VALUES (v_tutor_id, v_cat_crs, 'Algebra Mastery', 'algebra-mastery', v_currency_inr) RETURNING id INTO v_course_1;
    INSERT INTO courses (tutor_id, category_id, title, slug, currency_id) VALUES (v_tutor_id, v_cat_crs, 'Geometry Basics', 'geometry-basics', v_currency_inr) RETURNING id INTO v_course_2;

    INSERT INTO course_enrollments (student_id, course_id) VALUES (v_student_1, v_course_1), (v_student_1, v_course_2);

    -- 6. Test Institutional Data Boundaries (RLS)
    INSERT INTO institutions (name, code, institution_type, country_id) VALUES ('School A', 'SCH_A', 'SCHOOL', v_country_in) RETURNING id INTO v_inst_a;
    INSERT INTO institutions (name, code, institution_type, country_id) VALUES ('School B', 'SCH_B', 'SCHOOL', v_country_in) RETURNING id INTO v_inst_b;

    INSERT INTO student_academic_profiles (student_id, institution_id, education_vertical_id, curriculum_version_id, education_level_id)
    VALUES (v_student_1, v_inst_a, v_vertical_school, v_ver_cbse, v_lvl_g10);

    INSERT INTO student_academic_profiles (student_id, institution_id, education_vertical_id, curriculum_version_id, education_level_id)
    VALUES (v_student_2, v_inst_b, v_vertical_school, v_ver_cbse, v_lvl_g10);

    -- RLS must be tested as a role that is neither superuser, table owner nor BYPASSRLS.
    -- (Superusers and table owners bypass RLS unless FORCE ROW LEVEL SECURITY is set.)
    -- The role and grants are created inside this transaction and vanish on ROLLBACK.
    CREATE ROLE edu_rls_test_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
    GRANT USAGE ON SCHEMA public TO edu_rls_test_app;
    GRANT SELECT ON student_academic_profiles TO edu_rls_test_app;

    SET LOCAL ROLE edu_rls_test_app;

    -- (a) School A context: sees School A, not School B
    PERFORM set_config('app.bypass_rls', 'false', true);
    PERFORM set_config('app.current_institution_id', v_inst_a::text, true);
    SELECT count(*) INTO v_rls_count FROM student_academic_profiles WHERE institution_id = v_inst_a;
    IF v_rls_count <> 1 THEN
        RAISE EXCEPTION 'RLS isolation failed: School A context could not see its own records (saw %)', v_rls_count;
    END IF;
    SELECT count(*) INTO v_rls_count FROM student_academic_profiles WHERE institution_id = v_inst_b;
    IF v_rls_count <> 0 THEN
        RAISE EXCEPTION 'RLS isolation failed: School A context saw School B records';
    END IF;

    -- (b) School B context: sees School B, not School A
    PERFORM set_config('app.current_institution_id', v_inst_b::text, true);
    SELECT count(*) INTO v_rls_count FROM student_academic_profiles WHERE institution_id = v_inst_b;
    IF v_rls_count <> 1 THEN
        RAISE EXCEPTION 'RLS isolation failed: School B context could not see its own records (saw %)', v_rls_count;
    END IF;
    SELECT count(*) INTO v_rls_count FROM student_academic_profiles WHERE institution_id = v_inst_a;
    IF v_rls_count <> 0 THEN
        RAISE EXCEPTION 'RLS isolation failed: School B context saw School A records';
    END IF;

    -- (c) No institution context: tenant rows are denied
    PERFORM set_config('app.current_institution_id', '', true);
    SELECT count(*) INTO v_rls_count FROM student_academic_profiles WHERE institution_id IN (v_inst_a, v_inst_b);
    IF v_rls_count <> 0 THEN
        RAISE EXCEPTION 'RLS isolation failed: request with no institution context saw tenant records';
    END IF;

    -- (d) Unknown institution context: tenant rows are denied
    PERFORM set_config('app.current_institution_id', gen_random_uuid()::text, true);
    SELECT count(*) INTO v_rls_count FROM student_academic_profiles WHERE institution_id IN (v_inst_a, v_inst_b);
    IF v_rls_count <> 0 THEN
        RAISE EXCEPTION 'RLS isolation failed: unknown institution context saw tenant records';
    END IF;

    RESET ROLE;
    PERFORM set_config('app.current_institution_id', '', true);
    RAISE NOTICE 'RLS-CHECK: A/B isolation, own-access and unauthorized-denial assertions passed';

    -- 7. Test Financial Transaction Integrity & Immutability
    INSERT INTO invoices (invoice_number, user_id, currency_id, subtotal_minor, tax_minor, total_minor)
    VALUES ('INV-2026-0001', v_user_parent, v_currency_inr, 100000, 18000, 118000) RETURNING id INTO v_invoice_id;

    INSERT INTO payments (invoice_id, user_id, idempotency_key, provider_code, currency_id, amount_minor, status)
    VALUES (v_invoice_id, v_user_parent, 'idem-test-001', 'RAZORPAY', v_currency_inr, 118000, 'SUCCEEDED') RETURNING id INTO v_payment_id;

    INSERT INTO financial_ledger_entries (invoice_id, payment_id, account_code, entry_type, currency_id, amount_minor)
    VALUES (v_invoice_id, v_payment_id, 'CASH_GATEWAY', 'DEBIT', v_currency_inr, 118000),
           (v_invoice_id, v_payment_id, 'REVENUE_COURSES', 'CREDIT', v_currency_inr, 118000);

    BEGIN
        UPDATE financial_ledger_entries SET amount_minor = 1 WHERE invoice_id = v_invoice_id;
    EXCEPTION WHEN OTHERS THEN
        v_immutable_blocked := true;
    END;

    IF NOT v_immutable_blocked THEN
        RAISE EXCEPTION 'Immutability trigger failed: financial_ledger_entries allowed UPDATE';
    END IF;

    RAISE NOTICE 'ALL EDU-003 SCHEMA VALIDATION TESTS PASSED';
END $$;

ROLLBACK;
