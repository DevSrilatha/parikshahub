
-- Stop initialisation if any SQL statement fails
\set ON_ERROR_STOP on

-- ==========================================
-- Application and Finance Service
-- ==========================================

CREATE USER application_finance_user
WITH PASSWORD 'finance_local_dev';

CREATE DATABASE application_finance_db
OWNER application_finance_user;

-- ==========================================
-- Exam Operations Service
-- ==========================================

CREATE USER exam_operations_user
WITH PASSWORD 'exam_local_dev';

CREATE DATABASE exam_operations_db
OWNER exam_operations_user;

-- ==========================================
-- Evaluation Service
-- ==========================================

CREATE USER evaluation_user
WITH PASSWORD 'evaluation_local_dev';

CREATE DATABASE evaluation_db
OWNER evaluation_user;

-- ==========================================
-- Publication Service
-- ==========================================

CREATE USER publication_user
WITH PASSWORD 'publication_local_dev';

CREATE DATABASE publication_db
OWNER publication_user;

-- ==========================================
-- Notification Service
-- ==========================================

CREATE USER notification_user
WITH PASSWORD 'notification_local_dev';

CREATE DATABASE notification_db
OWNER notification_user;

-- ==========================================
-- Database access isolation
-- ==========================================

REVOKE ALL ON DATABASE application_finance_db FROM PUBLIC;
REVOKE ALL ON DATABASE exam_operations_db FROM PUBLIC;
REVOKE ALL ON DATABASE evaluation_db FROM PUBLIC;
REVOKE ALL ON DATABASE publication_db FROM PUBLIC;
REVOKE ALL ON DATABASE notification_db FROM PUBLIC;
