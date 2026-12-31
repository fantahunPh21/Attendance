-- MySQL dump 10.13  Distrib 9.6.0, for macos14.8 (x86_64)
--
-- Host: 127.0.0.1    Database: attendance_db
-- ------------------------------------------------------
-- Server version	9.6.0

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;
SET @MYSQLDUMP_TEMP_LOG_BIN = @@SESSION.SQL_LOG_BIN;
SET @@SESSION.SQL_LOG_BIN= 0;

--
-- GTID state at the beginning of the backup 
--

SET @@GLOBAL.GTID_PURGED=/*!80000 '+'*/ 'bed04b24-7093-11f1-8292-63d50493d677:1-33415';

--
-- Table structure for table `admin_users`
--

DROP TABLE IF EXISTS `admin_users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `admin_users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `username` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `password_hash` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `role` enum('admin','hr','user') COLLATE utf8mb4_unicode_ci DEFAULT 'user',
  `token` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `token_expires_at` datetime DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  KEY `idx_token` (`token`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `admin_users`
--

LOCK TABLES `admin_users` WRITE;
/*!40000 ALTER TABLE `admin_users` DISABLE KEYS */;
INSERT INTO `admin_users` VALUES (1,'admin','$2y$12$.XHxhokYBUCULPvxKhMkPe6he73nkmJwLQPDpyJIxO8o1NQiJlFz6','System Admin','admin','59b126801cc40d44574b652026b91f01ce67563afa3cac137e722ad578ec4cf6','2026-09-08 16:31:46','2026-09-07 16:21:36'),(2,'hruser','$2y$12$nLDGXbYOY/9I9BrQ3EgbZuzgRJ153ii78/CYvZB7s2AJidt17buPG','HR Person','hr','a3a4d5cc55bd1a63c77ed1ced7d33411ef8864cbf67991f71f9d0c750bb72e7c','2026-09-08 16:32:58','2026-09-07 16:32:57'),(3,'viewer','$2y$12$6dDK95KGie3zAU/vCUduIOQT6SXckzlgX0V0yoyHJsd7QWQ8cX4o6','Viewer','user',NULL,NULL,'2026-09-07 16:32:58');
/*!40000 ALTER TABLE `admin_users` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `attendance_corrections`
--

DROP TABLE IF EXISTS `attendance_corrections`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `attendance_corrections` (
  `id` int NOT NULL AUTO_INCREMENT,
  `employee_id` int NOT NULL,
  `work_date` date NOT NULL,
  `check_in` datetime DEFAULT NULL,
  `check_out` datetime DEFAULT NULL,
  `note` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_by` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_emp_day` (`employee_id`,`work_date`),
  CONSTRAINT `fk_corr_employee` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `attendance_corrections`
--

LOCK TABLES `attendance_corrections` WRITE;
/*!40000 ALTER TABLE `attendance_corrections` DISABLE KEYS */;
INSERT INTO `attendance_corrections` VALUES (2,1,'2026-09-03','2026-09-03 08:00:00','2026-09-03 17:00:00','fixed clock times',1,'2026-09-07 16:33:18');
/*!40000 ALTER TABLE `attendance_corrections` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `attendance_logs`
--

DROP TABLE IF EXISTS `attendance_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `attendance_logs` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `zk_uid` int NOT NULL,
  `employee_id` int DEFAULT NULL,
  `punch_time` datetime NOT NULL,
  `status` tinyint DEFAULT NULL,
  `verify_mode` tinyint DEFAULT NULL,
  `synced_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_punch` (`zk_uid`,`punch_time`),
  KEY `idx_employee_time` (`employee_id`,`punch_time`),
  KEY `idx_time` (`punch_time`),
  CONSTRAINT `fk_attendance_employee` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=227 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `attendance_logs`
--

LOCK TABLES `attendance_logs` WRITE;
/*!40000 ALTER TABLE `attendance_logs` DISABLE KEYS */;
INSERT INTO `attendance_logs` VALUES (1,1,1,'2026-09-01 08:58:00',0,15,'2026-09-07 14:08:35'),(2,1,1,'2026-09-01 17:02:00',1,15,'2026-09-07 14:08:35'),(3,2,2,'2026-09-01 09:12:00',0,1,'2026-09-07 14:08:35'),(4,2,2,'2026-09-01 17:30:00',1,1,'2026-09-07 14:08:35'),(5,3,3,'2026-09-01 08:55:00',0,15,'2026-09-07 14:08:35'),(6,3,3,'2026-09-01 16:50:00',1,15,'2026-09-07 14:08:35'),(7,4,4,'2026-09-01 09:00:00',0,1,'2026-09-07 14:08:35'),(8,4,4,'2026-09-01 17:10:00',1,1,'2026-09-07 14:08:35'),(9,5,5,'2026-09-02 09:05:00',0,15,'2026-09-07 14:08:35'),(10,5,5,'2026-09-02 18:00:00',1,15,'2026-09-07 14:08:35');
/*!40000 ALTER TABLE `attendance_logs` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `calendar_days`
--

DROP TABLE IF EXISTS `calendar_days`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `calendar_days` (
  `day` date NOT NULL,
  `is_workday` tinyint(1) NOT NULL DEFAULT '1',
  `is_holiday` tinyint(1) NOT NULL DEFAULT '0',
  `name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`day`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `calendar_days`
--

LOCK TABLES `calendar_days` WRITE;
/*!40000 ALTER TABLE `calendar_days` DISABLE KEYS */;
INSERT INTO `calendar_days` VALUES ('2026-09-01',1,0,NULL),('2026-09-02',1,0,NULL),('2026-09-03',1,0,NULL),('2026-09-04',1,0,NULL),('2026-09-07',1,0,NULL),('2026-09-08',1,0,NULL),('2026-09-15',1,1,'Holiday');
/*!40000 ALTER TABLE `calendar_days` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `daily_attendance`
--

DROP TABLE IF EXISTS `daily_attendance`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `daily_attendance` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `employee_id` int NOT NULL,
  `work_date` date NOT NULL,
  `shift_id` int DEFAULT NULL,
  `check_in` datetime DEFAULT NULL,
  `check_out` datetime DEFAULT NULL,
  `is_workday` tinyint(1) DEFAULT '1',
  `is_holiday` tinyint(1) DEFAULT '0',
  `status` enum('present','absent','late','leave','holiday','weekend') COLLATE utf8mb4_unicode_ci DEFAULT 'present',
  `late_minutes` int DEFAULT '0',
  `early_leave_minutes` int DEFAULT '0',
  `worked_minutes` int DEFAULT '0',
  `overtime_minutes` int DEFAULT '0',
  `absent_days` decimal(4,1) DEFAULT '0.0',
  `processed_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_emp_day` (`employee_id`,`work_date`),
  KEY `idx_date` (`work_date`),
  CONSTRAINT `fk_da_employee` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=107 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `daily_attendance`
--

LOCK TABLES `daily_attendance` WRITE;
/*!40000 ALTER TABLE `daily_attendance` DISABLE KEYS */;
INSERT INTO `daily_attendance` VALUES (1,1,'2026-09-01',1,'2026-09-01 08:58:00','2026-09-01 17:02:00',1,0,'present',0,0,484,0,0.0,'2026-09-07 14:10:23'),(2,2,'2026-09-01',1,'2026-09-01 09:12:00','2026-09-01 17:30:00',1,0,'late',7,0,485,13,0.0,'2026-09-07 14:10:23'),(3,3,'2026-09-01',1,'2026-09-01 08:55:00','2026-09-01 16:50:00',1,0,'present',0,10,475,0,0.0,'2026-09-07 14:10:23'),(4,4,'2026-09-01',1,'2026-09-01 09:00:00','2026-09-01 17:10:00',1,0,'present',0,0,485,5,0.0,'2026-09-07 14:10:23'),(5,5,'2026-09-01',1,NULL,NULL,1,0,'leave',0,0,0,0,0.0,'2026-09-07 14:10:23'),(6,1,'2026-09-02',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(7,2,'2026-09-02',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(8,3,'2026-09-02',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(9,4,'2026-09-02',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(10,5,'2026-09-02',1,'2026-09-02 09:05:00','2026-09-02 18:00:00',1,0,'present',0,0,485,50,0.0,'2026-09-07 14:11:55'),(11,1,'2026-09-03',1,'2026-09-03 08:00:00','2026-09-03 17:00:00',1,0,'present',0,0,485,55,0.0,'2026-09-07 16:33:18'),(12,2,'2026-09-03',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(13,3,'2026-09-03',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(14,4,'2026-09-03',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(15,5,'2026-09-03',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(16,1,'2026-09-04',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(17,2,'2026-09-04',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(18,3,'2026-09-04',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(19,4,'2026-09-04',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(20,5,'2026-09-04',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(21,1,'2026-09-05',1,NULL,NULL,0,0,'weekend',0,0,0,0,0.0,'2026-09-07 14:10:23'),(22,2,'2026-09-05',1,NULL,NULL,0,0,'weekend',0,0,0,0,0.0,'2026-09-07 14:10:23'),(23,3,'2026-09-05',1,NULL,NULL,0,0,'weekend',0,0,0,0,0.0,'2026-09-07 14:10:23'),(24,4,'2026-09-05',1,NULL,NULL,0,0,'weekend',0,0,0,0,0.0,'2026-09-07 14:10:23'),(25,5,'2026-09-05',1,NULL,NULL,0,0,'weekend',0,0,0,0,0.0,'2026-09-07 14:10:23'),(26,1,'2026-09-06',1,NULL,NULL,0,0,'weekend',0,0,0,0,0.0,'2026-09-07 14:10:23'),(27,2,'2026-09-06',1,NULL,NULL,0,0,'weekend',0,0,0,0,0.0,'2026-09-07 14:10:23'),(28,3,'2026-09-06',1,NULL,NULL,0,0,'weekend',0,0,0,0,0.0,'2026-09-07 14:10:23'),(29,4,'2026-09-06',1,NULL,NULL,0,0,'weekend',0,0,0,0,0.0,'2026-09-07 14:10:23'),(30,5,'2026-09-06',1,NULL,NULL,0,0,'weekend',0,0,0,0,0.0,'2026-09-07 14:10:23'),(31,1,'2026-09-07',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(32,2,'2026-09-07',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(33,3,'2026-09-07',1,NULL,NULL,1,0,'leave',0,0,0,0,0.0,'2026-09-07 16:28:20'),(34,4,'2026-09-07',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(35,5,'2026-09-07',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(36,1,'2026-09-08',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(37,2,'2026-09-08',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(38,3,'2026-09-08',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(39,4,'2026-09-08',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(40,5,'2026-09-08',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 14:10:23'),(106,8,'2026-09-03',1,NULL,NULL,1,0,'absent',0,0,0,0,1.0,'2026-09-07 16:33:18');
/*!40000 ALTER TABLE `daily_attendance` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `departments`
--

DROP TABLE IF EXISTS `departments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `departments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `departments`
--

LOCK TABLES `departments` WRITE;
/*!40000 ALTER TABLE `departments` DISABLE KEYS */;
INSERT INTO `departments` VALUES (1,'Engineering'),(2,'Finance'),(3,'HR'),(4,'Operations');
/*!40000 ALTER TABLE `departments` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `employee_shifts`
--

DROP TABLE IF EXISTS `employee_shifts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `employee_shifts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `employee_id` int NOT NULL,
  `shift_id` int NOT NULL,
  `start_date` date NOT NULL,
  `end_date` date DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_emp_shift` (`employee_id`,`start_date`),
  KEY `fk_es_shift` (`shift_id`),
  CONSTRAINT `fk_es_employee` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_es_shift` FOREIGN KEY (`shift_id`) REFERENCES `shifts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `employee_shifts`
--

LOCK TABLES `employee_shifts` WRITE;
/*!40000 ALTER TABLE `employee_shifts` DISABLE KEYS */;
INSERT INTO `employee_shifts` VALUES (1,1,1,'2026-09-01',NULL),(2,2,1,'2026-09-01','2026-09-08');
/*!40000 ALTER TABLE `employee_shifts` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `employees`
--

DROP TABLE IF EXISTS `employees`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `employees` (
  `id` int NOT NULL AUTO_INCREMENT,
  `zk_uid` int NOT NULL,
  `zk_userid` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `card_no` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `role` tinyint DEFAULT '0',
  `employee_no` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `department_id` int DEFAULT NULL,
  `employment_date` date DEFAULT NULL,
  `pay_type` enum('hourly','salary') COLLATE utf8mb4_unicode_ci DEFAULT 'salary',
  `hourly_rate` decimal(10,2) DEFAULT NULL,
  `salary` decimal(12,2) DEFAULT NULL,
  `active` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_zk_uid` (`zk_uid`),
  UNIQUE KEY `uniq_zk_userid` (`zk_userid`),
  KEY `idx_department` (`department_id`),
  CONSTRAINT `fk_employee_department` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `employees`
--

LOCK TABLES `employees` WRITE;
/*!40000 ALTER TABLE `employees` DISABLE KEYS */;
INSERT INTO `employees` VALUES (1,1,'1001','Alice Johnson','A1001',0,'EMP001',1,'2022-03-01','salary',NULL,150000.00,1,'2026-09-07 14:08:35','2026-09-07 14:08:35'),(2,2,'1002','Bob Smith','A1002',0,'EMP002',2,'2021-07-15','hourly',450.00,160000.00,1,'2026-09-07 14:08:35','2026-09-07 14:12:08'),(3,3,'1003','Carol White','A1003',0,'EMP003',3,'2020-01-10','salary',NULL,120000.00,1,'2026-09-07 14:08:35','2026-09-07 14:08:35'),(4,4,'1004','David Brown','A1004',0,'EMP004',4,'2023-05-20','hourly',380.00,NULL,1,'2026-09-07 14:08:35','2026-09-07 14:08:35'),(5,5,'1005','Eve Green','A1005',0,'EMP005',1,'2024-02-01','salary',NULL,90000.00,1,'2026-09-07 14:08:35','2026-09-07 14:08:35'),(6,999,NULL,'Test New Hires',NULL,0,'T-99',4,NULL,'salary',NULL,3500.00,0,'2026-09-07 16:27:40','2026-09-07 16:27:40'),(8,7777,NULL,'Hired By HR',NULL,0,NULL,2,NULL,'salary',NULL,NULL,1,'2026-09-07 16:32:58','2026-09-07 16:32:58');
/*!40000 ALTER TABLE `employees` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `leave_requests`
--

DROP TABLE IF EXISTS `leave_requests`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `leave_requests` (
  `id` int NOT NULL AUTO_INCREMENT,
  `employee_id` int NOT NULL,
  `date_from` date NOT NULL,
  `date_to` date NOT NULL,
  `type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT 'annual',
  `hours` decimal(6,2) DEFAULT NULL,
  `status` enum('pending','approved','rejected') COLLATE utf8mb4_unicode_ci DEFAULT 'pending',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_employee` (`employee_id`),
  CONSTRAINT `fk_leave_employee` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `leave_requests`
--

LOCK TABLES `leave_requests` WRITE;
/*!40000 ALTER TABLE `leave_requests` DISABLE KEYS */;
INSERT INTO `leave_requests` VALUES (1,5,'2026-09-01','2026-09-01','annual',8.00,'approved','2026-09-07 14:08:35'),(2,3,'2026-09-07','2026-09-07','sick',NULL,'approved','2026-09-07 14:12:08');
/*!40000 ALTER TABLE `leave_requests` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `payroll_lines`
--

DROP TABLE IF EXISTS `payroll_lines`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `payroll_lines` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `run_id` int NOT NULL,
  `employee_id` int NOT NULL,
  `regular_hours` decimal(8,2) DEFAULT '0.00',
  `overtime_hours` decimal(8,2) DEFAULT '0.00',
  `late_minutes_total` int DEFAULT '0',
  `absent_days_total` decimal(6,1) DEFAULT '0.0',
  `leave_days` decimal(6,1) DEFAULT '0.0',
  `gross_pay` decimal(12,2) DEFAULT '0.00',
  `deductions` decimal(12,2) DEFAULT '0.00',
  `net_pay` decimal(12,2) DEFAULT '0.00',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_run_employee` (`run_id`,`employee_id`),
  KEY `fk_pl_employee` (`employee_id`),
  CONSTRAINT `fk_pl_employee` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pl_run` FOREIGN KEY (`run_id`) REFERENCES `payroll_runs` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=13 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `payroll_lines`
--

LOCK TABLES `payroll_lines` WRITE;
/*!40000 ALTER TABLE `payroll_lines` DISABLE KEYS */;
INSERT INTO `payroll_lines` VALUES (1,1,1,8.07,0.00,0,0.0,0.0,6980.93,0.00,6980.93),(2,1,3,7.92,0.00,0,0.0,0.0,5480.90,0.00,5480.90),(3,1,4,8.08,0.08,0,0.0,0.0,3119.14,0.00,3119.14),(4,1,5,8.08,0.83,0,0.0,0.0,4846.20,0.00,4846.20),(5,2,1,8.07,0.00,0,0.0,0.0,6980.93,0.00,6980.93),(6,2,3,7.92,0.00,0,0.0,0.0,5480.90,0.00,5480.90),(7,2,4,8.08,0.08,0,0.0,0.0,3119.14,0.00,3119.14),(8,2,5,8.08,0.83,0,0.0,0.0,4846.20,0.00,4846.20),(9,3,1,8.07,0.00,0,0.0,0.0,6980.93,0.00,6980.93),(10,3,3,7.92,0.00,0,0.0,0.0,5480.90,0.00,5480.90),(11,3,4,8.08,0.08,0,0.0,0.0,3119.14,0.00,3119.14),(12,3,5,8.08,0.83,0,0.0,0.0,4846.20,0.00,4846.20);
/*!40000 ALTER TABLE `payroll_lines` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `payroll_runs`
--

DROP TABLE IF EXISTS `payroll_runs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `payroll_runs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `period_start` date NOT NULL,
  `period_end` date NOT NULL,
  `description` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('draft','approved') COLLATE utf8mb4_unicode_ci DEFAULT 'draft',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `payroll_runs`
--

LOCK TABLES `payroll_runs` WRITE;
/*!40000 ALTER TABLE `payroll_runs` DISABLE KEYS */;
INSERT INTO `payroll_runs` VALUES (1,'2026-09-01','2026-09-08','Test run','draft','2026-09-07 14:12:00'),(2,'2026-09-01','2026-09-08','API run','draft','2026-09-07 14:12:08'),(3,'2026-09-01','2026-09-08','Sep test','approved','2026-09-07 16:28:20');
/*!40000 ALTER TABLE `payroll_runs` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `shifts`
--

DROP TABLE IF EXISTS `shifts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `shifts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `start_time` time NOT NULL,
  `end_time` time NOT NULL,
  `break_start` time DEFAULT NULL,
  `break_end` time DEFAULT NULL,
  `grace_period` smallint DEFAULT '0',
  `overtime_grace` smallint DEFAULT '0',
  `active` tinyint(1) DEFAULT '1',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `shifts`
--

LOCK TABLES `shifts` WRITE;
/*!40000 ALTER TABLE `shifts` DISABLE KEYS */;
INSERT INTO `shifts` VALUES (1,'Default 9-5','09:00:00','17:00:00',NULL,NULL,5,5,1),(2,'Night','22:00:00','06:00:00',NULL,NULL,0,0,1);
/*!40000 ALTER TABLE `shifts` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `sync_state`
--

DROP TABLE IF EXISTS `sync_state`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sync_state` (
  `id` int NOT NULL AUTO_INCREMENT,
  `device_ip` varchar(45) COLLATE utf8mb4_unicode_ci NOT NULL,
  `key_name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_punch_time` datetime DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_device_key` (`device_ip`,`key_name`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `sync_state`
--

LOCK TABLES `sync_state` WRITE;
/*!40000 ALTER TABLE `sync_state` DISABLE KEYS */;
/*!40000 ALTER TABLE `sync_state` ENABLE KEYS */;
UNLOCK TABLES;
SET @@SESSION.SQL_LOG_BIN = @MYSQLDUMP_TEMP_LOG_BIN;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-09-09 10:43:30
