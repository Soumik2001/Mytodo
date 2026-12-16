-- Mytodo schema for MySQL 8. Applied by `npm run db:setup` (db/setup.mjs).
-- Every table says ENGINE=InnoDB: some MySQL installs (WampServer) default to MyISAM, which
-- silently ignores foreign keys, so nothing would cascade or be checked.

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(120) NOT NULL,
  email         VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(200) NULL,            -- NULL until an invited member sets a password
  job_title     VARCHAR(120) NOT NULL DEFAULT '',
  phone         VARCHAR(40)  NOT NULL DEFAULT '',
  bio           TEXT NULL,
  last_seen_at  DATETIME NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sessions (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,        -- SHA-256 of the cookie value
  team_id    INT UNSIGNED NULL,               -- the team this browser is looking at; NULL means the first one
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS teams (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name       VARCHAR(120) NOT NULL,
  created_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS team_members (
  team_id   INT UNSIGNED NOT NULL,
  user_id   INT UNSIGNED NOT NULL,
  -- admin: everything, including who is an admin. manager: runs the team's work. member: own tasks only.
  role      ENUM('admin', 'manager', 'member') NOT NULL DEFAULT 'member',
  joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Set when someone is removed. The row stays so their old tasks and messages still show a name.
  removed_at DATETIME NULL,
  PRIMARY KEY (team_id, user_id),
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- The columns of a team's task board, in order. Each team defines its own.
-- kind is what the app needs to know about a stage, whatever it is called:
--   todo   not started (new tasks go into the first of these)
--   active being worked on
--   review waiting for a manager to approve or send back
--   done   finished (no longer counts as open)
--   hold   paused
CREATE TABLE IF NOT EXISTS team_stages (
  id       INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  team_id  INT UNSIGNED NOT NULL,
  name     VARCHAR(60) NOT NULL,
  color    VARCHAR(20) NOT NULL DEFAULT 'slate',
  kind     ENUM('todo', 'active', 'review', 'done', 'hold', 'archived') NOT NULL,
  position INT NOT NULL,
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  INDEX idx_stages_team (team_id, position)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tasks (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  team_id      INT UNSIGNED NOT NULL,
  title        VARCHAR(200) NOT NULL,
  client       VARCHAR(120) NOT NULL DEFAULT '',
  description  TEXT NULL,
  stage_id     INT UNSIGNED NOT NULL,
  priority     ENUM('urgent', 'high', 'medium', 'low') NOT NULL DEFAULT 'medium',
  assignee_id  INT UNSIGNED NOT NULL,
  created_by   INT UNSIGNED NOT NULL,
  due_date     DATE NOT NULL,
  submitted_at DATETIME NULL,                 -- when it last entered review
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  FOREIGN KEY (assignee_id) REFERENCES users(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (stage_id) REFERENCES team_stages(id),
  INDEX idx_tasks_board (team_id, stage_id),
  INDEX idx_tasks_assignee (assignee_id, due_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS task_status_history (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  task_id     INT UNSIGNED NOT NULL,
  from_status VARCHAR(20) NULL,
  to_status   VARCHAR(20) NOT NULL,
  changed_by  INT UNSIGNED NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (changed_by) REFERENCES users(id),
  INDEX idx_history_task (task_id, created_at)
) ENGINE=InnoDB;

-- The "recent activity" feed.
CREATE TABLE IF NOT EXISTS activity (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  team_id    INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  text       VARCHAR(400) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_activity_team (team_id, created_at)
) ENGINE=InnoDB;

-- shortcut: recipient_id NULL means the team chat, otherwise a 1:1 message.
-- Upgrade to chat_rooms + chat_room_members when extra group chats are needed.
CREATE TABLE IF NOT EXISTS messages (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  team_id      INT UNSIGNED NOT NULL,
  sender_id    INT UNSIGNED NOT NULL,
  recipient_id INT UNSIGNED NULL,
  body         TEXT NOT NULL,
  file_name    VARCHAR(255) NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  FOREIGN KEY (sender_id) REFERENCES users(id),
  FOREIGN KEY (recipient_id) REFERENCES users(id),
  INDEX idx_messages_team (team_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  text       VARCHAR(400) NOT NULL,
  href       VARCHAR(200) NOT NULL DEFAULT '/',
  read_at    DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notifications_user (user_id, read_at, created_at)
) ENGINE=InnoDB;

-- Uploaded files (chat attachments, task attachments, profile photos). The bytes live on disk
-- in UPLOAD_DIR under stored_name; the original name is only ever used as a download label.
-- The clients a team files its tasks under. tasks.client holds the name as text, so removing a
-- client here only takes it off the list offered for new tasks.
CREATE TABLE IF NOT EXISTS clients (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  team_id    INT UNSIGNED NOT NULL,
  name       VARCHAR(120) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_client (team_id, name),
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS files (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  team_id       INT UNSIGNED NOT NULL,
  uploader_id   INT UNSIGNED NOT NULL,
  stored_name   VARCHAR(64) NOT NULL UNIQUE,
  original_name VARCHAR(255) NOT NULL,
  mime_type     VARCHAR(127) NOT NULL,
  size_bytes    BIGINT UNSIGNED NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  FOREIGN KEY (uploader_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS task_files (
  task_id INT UNSIGNED NOT NULL,
  file_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (task_id, file_id),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- tasks.due_time, tasks.links (a JSON list of web addresses),
-- tasks.archived_at (when a task entered an archived stage; it is deleted 15 days later),
-- messages.file_id, messages.reply_to_id, messages.mentions, messages.edited_at, messages.deleted_at and users.avatar_file_id are added by db/setup.mjs (addColumnIfMissing),
-- so an existing database gains them without losing data.

-- One row per browser that has turned on push notifications for a user.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id       INT UNSIGNED NOT NULL,
  endpoint      TEXT NOT NULL,
  endpoint_hash CHAR(64) NOT NULL UNIQUE,     -- SHA-256 of endpoint, since TEXT cannot be unique
  p256dh        VARCHAR(255) NOT NULL,
  auth          VARCHAR(255) NOT NULL,
  user_agent    VARCHAR(255) NOT NULL DEFAULT '',
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_push_user (user_id)
) ENGINE=InnoDB;

-- One-time links for setting a new password (forgot password, and first sign-in after an invite).
CREATE TABLE IF NOT EXISTS password_resets (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,        -- SHA-256 of the token in the link
  expires_at DATETIME NOT NULL,
  used_at    DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- How far each user has read each conversation. chat_key is 'team' for the team chat,
-- or the other person's user id for a 1:1 chat. Messages with a higher id from someone else are unread.
CREATE TABLE IF NOT EXISTS chat_reads (
  user_id         INT UNSIGNED NOT NULL,
  chat_key        VARCHAR(20) NOT NULL,
  last_message_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (user_id, chat_key),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS task_comments (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  task_id    INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  body       TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_comments_task (task_id, created_at)
) ENGINE=InnoDB;
