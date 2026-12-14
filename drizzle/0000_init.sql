CREATE TABLE "copies" (
	"video_key" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"backend" text DEFAULT 'folder' NOT NULL,
	"file_name" text,
	"size_bytes" bigint,
	"expected_bytes" bigint,
	"mime_type" text,
	"height" integer,
	"fps" integer,
	"video_codec" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"next_attempt_at" timestamp with time zone,
	"priority" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ready_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "kept_playlists" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"playlist_id" text NOT NULL,
	"name" text NOT NULL,
	"kept_at" timestamp with time zone DEFAULT now() NOT NULL,
	"synced_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "kept_videos" (
	"kept_playlist_id" text NOT NULL,
	"video_key" text NOT NULL,
	"url" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"thumbnail" text,
	"duration_seconds" integer,
	"position" integer NOT NULL,
	CONSTRAINT "kept_videos_kept_playlist_id_video_key_pk" PRIMARY KEY("kept_playlist_id","video_key")
);
--> statement-breakpoint
CREATE TABLE "secrets" (
	"name" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"access" text,
	"quota_bytes" bigint,
	"quota_override" boolean DEFAULT false NOT NULL,
	"max_height" integer,
	"max_height_override" boolean DEFAULT false NOT NULL,
	"last_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "kept_videos" ADD CONSTRAINT "kept_videos_kept_playlist_id_kept_playlists_id_fk" FOREIGN KEY ("kept_playlist_id") REFERENCES "public"."kept_playlists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "copies_status" ON "copies" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "kept_playlists_user_playlist" ON "kept_playlists" USING btree ("user_id","playlist_id");--> statement-breakpoint
CREATE INDEX "kept_videos_video_key" ON "kept_videos" USING btree ("video_key");