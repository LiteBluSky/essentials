ALTER TABLE `calendar_blocks` ADD `remind_minutes` integer DEFAULT 0;--> statement-breakpoint
ALTER TABLE `calendar_blocks` ADD `reminded_for` text;