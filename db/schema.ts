import { relations } from "drizzle-orm";
import {
   type AnySQLiteColumn,
   blob,
   customType,
   index,
   integer,
   numeric,
   primaryKey,
   sqliteTable,
   text,
} from "drizzle-orm/sqlite-core";

import type { RoleName } from "~/utils/roleUtils";

/**
 * A point in time, stored as ISO 8601 in UTC, like 2026-06-01T10:00:00.000Z. Always the same length, so it sorts as text.
 * Don't use CURRENT_TIMESTAMP for these columns, since it leaves out the time zone.
 * Calendar dates, like the day of an event, are not points in time and are stored as yyyy-MM-dd.
 */
const timestamp = customType<{ data: Date; driverData: string }>({
   dataType: () => "text",
   toDriver: (date) => date.toISOString(),
   fromDriver: (text) => new Date(text),
});

export const user = sqliteTable("gata_user", {
   id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
   subscribe: integer("subscribe", { mode: "boolean" }).default(false).notNull(),
   // Push about events on this date in earlier years
   memoryNotifications: integer("memory_notifications", { mode: "boolean" }).default(true).notNull(),
   primaryExternalUserId: text("primary_external_user_id").notNull().unique(),
   name: text("name").notNull().unique(),
   picture: text("picture").notNull(),
   originalPicture: text("original_picture"),
   /** Turns off notifications about the chat, except when someone tags the user */
   chatUnsubscribed: integer("chat_unsubscribed", { mode: "boolean" }).default(false).notNull(),
   /** The newest message in the chat the user has seen. Missing until they open the chat for the first time */
   chatLastReadMessageId: integer("chat_last_read_message_id"),
});

export const externalUser = sqliteTable("external_user", {
   id: text("id").primaryKey(),
   name: text("name").notNull(),
   email: text("email").notNull(),
   picture: text("picture"),
   lastSeen: timestamp("last_seen").notNull(),
   userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
});

export type ExternalUser = typeof externalUser.$inferSelect;

/**
 * One-time codes sent by email. Several can be active for the same email, since each
 * one belongs to the browser that asked for it.
 */
export const loginCode = sqliteTable("login_code", {
   id: text("id").primaryKey(),
   email: text("email").notNull(),
   codeHash: text("code_hash").notNull(),
   expiresAt: integer("expires_at").notNull(),
   attempts: integer("attempts").notNull().default(0),
});

/**
 * Kept apart from external_user, because external users are sent to the browser.
 * Keyed by lower case email, so it doesn't depend on which external user the email leads to.
 */
export const passwordCredential = sqliteTable("password_credential", {
   email: text("email").primaryKey(),
   passwordHash: text("password_hash").notNull(),
});

export const role = sqliteTable("gata_role", {
   id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
   name: text("name").notNull(),
   roleName: integer("role_name").default(0).notNull().unique().$type<RoleName>(),
});

export type Role = typeof role.$inferSelect;

export const userRoles = sqliteTable("gata_user_roles", {
   usersId: text("users_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
   roleId: text("roles_id")
      .notNull()
      .references(() => role.id),
});

export const pushSubscriptions = sqliteTable("push_subscriptions", {
   userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
   endpoint: text("endpoint").primaryKey(),
   subscription: blob("subscription", { mode: "json" }).notNull(),
});

export type PushSubscription = typeof pushSubscriptions.$inferSelect;

export const responsibilityNote = sqliteTable("responsibility_note", {
   id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
   lastModifiedBy: text("last_modified_by").notNull(),
   lastModifiedDate: timestamp("last_modified_date")
      .$defaultFn(() => new Date())
      .notNull(),
   text: text("text").notNull().default(""),
   responsibilityYearId: text("resonsibility_year_id")
      .references(() => responsibilityYear.id, { onDelete: "cascade" })
      .unique()
      .notNull(),
});

export const responsibility = sqliteTable("responsibility", {
   id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
   description: text("description").notNull(),
   name: text("name", { length: 255 }).notNull(),
});

export const contingent = sqliteTable(
   "gata_contingent",
   {
      userId: text("gata_user_id")
         .references(() => user.id, { onDelete: "cascade" })
         .notNull(),
      isPaid: integer("is_paid", { mode: "boolean" }).notNull(),
      year: integer("year").notNull(),
      amount: integer("amount")
         .notNull()
         .default(600)
         .$defaultFn(() => Number(process.env.DEFAULT_CONTINGENT_SIZE)),
   },
   (table) => ({ pk: primaryKey({ columns: [table.year, table.userId] }) })
);

/** The days contingent reminders were sent, so members only get each of them once */
export const contingentReminderRun = sqliteTable(
   "contingent_reminder_run",
   {
      date: text("date").notNull(), // yyyy-MM-dd
      channel: text("channel", { enum: ["push", "email"] }).notNull(),
   },
   (table) => [primaryKey({ columns: [table.date, table.channel] })]
);

export const responsibilityYear = sqliteTable("responsibility_year", {
   id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
   responsibilityId: text("responsibility_id")
      .references(() => responsibility.id)
      .notNull(),
   userId: text("user_id")
      .references(() => user.id, { onDelete: "cascade" })
      .notNull(),
   year: integer("year").notNull(),
});

export const gataReport = sqliteTable("gata_report", {
   id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
   content: text("content"),
   createdDate: timestamp("created_date")
      .$defaultFn(() => new Date())
      .notNull(),
   description: text("description").default("").notNull(),
   lastModifiedBy: text("last_modified_by").notNull(),
   lastModifiedDate: timestamp("last_modified_date")
      .$defaultFn(() => new Date())
      .notNull(),
   title: text("title").notNull(),
   type: integer("type").notNull(),
   createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
   isDeleted: integer("is_deleted", { mode: "boolean" }).default(false).notNull(),
});

export type GataReport = typeof gataReport.$inferSelect;

export const userTimelineEvent = sqliteTable("user_timeline_event", {
   id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
   userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
   eventType: text("event_type", { enum: ["civil-status", "home", "work"] }).notNull(),
   eventDate: text("event_date").notNull(), // yyyy-MM-dd
   description: text("description").default("").notNull(),
   place: text("place"),
   longitude: numeric("longitude", { mode: "number" }),
   latitude: numeric("latitude", { mode: "number" }),
   isVerified: integer("is_verified", { mode: "boolean" }).default(false).notNull(),
   createdAt: timestamp("created_at")
      .$defaultFn(() => new Date())
      .notNull(),
   createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
});

export const gataEvent = sqliteTable("gata_event", {
   id: integer("id").primaryKey(),
   title: text("title").notNull(),
   description: text("description").notNull(),
   startDate: text("start_date"), // yyyy-MM-dd
   startTime: text("start_time"), // kk.mm
   endDate: text("end_date"), // yyyy-MM-dd, the last day. Missing if the event lasts one day.
   createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
   visibility: text("visibility", { enum: ["everyone", "event-organizers"] })
      .default("everyone")
      .notNull(),
   zipUrl: text("zip_url"),
   isDeleted: integer("is_deleted", { mode: "boolean" }).default(false).notNull(),
   // When everyone could first see the event with a date. Missing if they can't, or if it was before the column was added.
   dateAnnouncedAt: timestamp("date_announced_at"),
   // When everyone could first see the event. Missing if they can't, or if it was before the column was added.
   publishedAt: timestamp("published_at"),
});

/** The recap is worked out from the events of the year. This only has the years members have been notified about. */
export const yearlyRecap = sqliteTable("yearly_recap", {
   year: integer("year").primaryKey(),
   publishedAt: timestamp("published_at")
      .$defaultFn(() => new Date())
      .notNull(),
});

export const eventOrganizer = sqliteTable(
   "event_organizer",
   {
      eventId: integer("event_id")
         .notNull()
         .references(() => gataEvent.id, { onDelete: "cascade" }),
      userId: text("user_id")
         .notNull()
         .references(() => user.id, { onDelete: "cascade" }),
   },
   (table) => ({ pk: primaryKey({ columns: [table.eventId, table.userId] }) })
);

export const eventPolls = sqliteTable("event_polls", {
   eventId: integer("event_id")
      .references(() => gataEvent.id, { onDelete: "cascade" })
      .notNull(),
   pollId: integer("poll_id")
      .references(() => poll.id, { onDelete: "cascade" })
      .notNull(),
});

export const poll = sqliteTable("poll", {
   id: integer("id").primaryKey(),
   name: text("name").notNull(),
   type: text("type", { enum: ["date", "text"] }).notNull(),
   canSelectMultiple: integer("can_select_multiple", { mode: "boolean" }).notNull(),
   canAddSuggestions: integer("can_add_suggestions", { mode: "boolean" }).notNull(),
   isAnonymous: integer("is_anonymous", { mode: "boolean" }).notNull(),
   isActive: integer("is_active", { mode: "boolean" }).default(true).notNull(),
   // Missing on polls from before the column was added.
   createdAt: timestamp("created_at").$defaultFn(() => new Date()),
   // The last time it was made active again after being finished
   reopenedAt: timestamp("reopened_at"),
});

export const pollOption = sqliteTable("poll_option", {
   id: integer("id").primaryKey(),
   textOption: text("text_option").notNull(),
   pollId: integer("poll_id")
      .notNull()
      .references(() => poll.id, { onDelete: "cascade" }),
});

export const cloudinaryImage = sqliteTable("cloudinary_image", {
   cloudUrl: text("cloud_url").notNull(),
   cloudId: text("cloud_id").primaryKey(),
   width: integer("width").notNull(),
   height: integer("height").notNull(),
   isDeleted: integer("is_deleted", { mode: "boolean" }).notNull().default(false),
   type: text("type"),
   // Missing on images from before the column was added, see poll.createdAt
   uploadedAt: timestamp("uploaded_at").$defaultFn(() => new Date()),
});

export type CloudinaryImage = Omit<typeof cloudinaryImage.$inferSelect, "isDeleted" | "uploadedAt">;

export const imageLikes = sqliteTable(
   "image_likes",
   {
      cloudId: text("cloud_id")
         .notNull()
         .references(() => cloudinaryImage.cloudId, { onDelete: "cascade" }),
      userId: text("user_id")
         .notNull()
         .references(() => user.id, { onDelete: "cascade" }),
      type: text("type").notNull(),
   },
   (table) => ({ pk: primaryKey({ columns: [table.cloudId, table.userId] }) })
);

export const eventCloudinaryImages = sqliteTable("event_cloudinary_images", {
   // Ikke slett bilde hvis event slettes
   eventId: integer("event_id")
      .references(() => gataEvent.id)
      .notNull(),
   cloudId: text("cloudinary_cloud_id")
      .references(() => cloudinaryImage.cloudId, { onDelete: "cascade", onUpdate: "cascade" })
      .notNull(),
});

export const reportFiles = sqliteTable("report_files", {
   reportId: text("report_id")
      .references(() => gataReport.id)
      .notNull(),
   fileId: text("file_id")
      .references(() => cloudinaryImage.cloudId, { onDelete: "cascade", onUpdate: "cascade" })
      .notNull(),
});

export const pollVote = sqliteTable(
   "poll_vote",
   {
      pollId: integer("poll_id")
         .notNull()
         .references(() => poll.id, { onDelete: "cascade" }),
      pollOptionId: integer("poll_option_id")
         .notNull()
         .references(() => pollOption.id, { onDelete: "cascade" }),
      userId: text("user_id")
         .notNull()
         .references(() => user.id, { onDelete: "cascade" }),
   },
   (table) => ({ pk: primaryKey({ columns: [table.pollId, table.pollOptionId, table.userId] }) })
);

export const eventParticipants = sqliteTable(
   "event_participants",
   {
      eventId: integer("event_id")
         .notNull()
         .references(() => gataEvent.id, { onDelete: "cascade" }),
      userId: text("user_id")
         .notNull()
         .references(() => user.id, { onDelete: "cascade" }),
      isParticipating: integer("is_participating", { mode: "boolean" }),
      notAttendingReason: text("not_attending_reason"),
      unsubscribed: integer("unsubscribed", { mode: "boolean" }).notNull().default(false),
   },
   (table) => ({ pk: primaryKey({ columns: [table.eventId, table.userId] }) })
);

/** The days the answer, vote and memory reminders were sent, so they are only looked for once a day */
export const reminderRun = sqliteTable("reminder_run", {
   date: text("date").primaryKey(), // yyyy-MM-dd
});

/** Every reminder sent to a member, used to limit how many they get */
export const reminder = sqliteTable(
   "reminder",
   {
      id: integer("id").primaryKey(),
      userId: text("user_id")
         .notNull()
         .references(() => user.id, { onDelete: "cascade" }),
      type: text("type", { enum: ["answer", "vote", "tomorrow", "memory"] }).notNull(),
      eventId: integer("event_id")
         .notNull()
         .references(() => gataEvent.id, { onDelete: "cascade" }),
      // Only for the type "vote"
      pollId: integer("poll_id").references(() => poll.id, { onDelete: "cascade" }),
      sentDate: text("sent_date").notNull(), // yyyy-MM-dd
   },
   (table) => [index("reminder_user_event_idx").on(table.userId, table.eventId)]
);

export const eventMessages = sqliteTable(
   "event_messages",
   {
      eventId: integer("event_id")
         .notNull()
         .references(() => gataEvent.id, { onDelete: "cascade" }),
      messageId: integer("message_id")
         .notNull()
         .references(() => messages.id, { onDelete: "cascade" }),
   },
   (table) => ({ pk: primaryKey({ columns: [table.eventId, table.messageId] }) })
);

export const eventMessagesRelations = relations(eventMessages, ({ one }) => ({
   event: one(gataEvent, {
      fields: [eventMessages.eventId],
      references: [gataEvent.id],
   }),
   message: one(messages, {
      fields: [eventMessages.messageId],
      references: [messages.id],
   }),
}));

/** Messages in the chat, which don't belong to an event */
export const chatMessages = sqliteTable("chat_messages", {
   messageId: integer("message_id")
      .primaryKey()
      .references(() => messages.id, { onDelete: "cascade" }),
   /** The message it quotes */
   replyToId: integer("reply_to_id").references((): AnySQLiteColumn => chatMessages.messageId, {
      onDelete: "set null",
   }),
});

export const chatImages = sqliteTable(
   "chat_images",
   {
      messageId: integer("message_id")
         .notNull()
         .references(() => chatMessages.messageId, { onDelete: "cascade" }),
      cloudId: text("cloud_id")
         .notNull()
         .references(() => cloudinaryImage.cloudId, { onDelete: "cascade", onUpdate: "cascade" }),
      /** The order they were picked in */
      position: integer("position").notNull(),
   },
   (table) => [primaryKey({ columns: [table.messageId, table.cloudId] })]
);

export const chatMessagesRelations = relations(chatMessages, ({ one, many }) => ({
   message: one(messages, {
      fields: [chatMessages.messageId],
      references: [messages.id],
   }),
   replyTo: one(chatMessages, {
      fields: [chatMessages.replyToId],
      references: [chatMessages.messageId],
   }),
   images: many(chatImages),
}));

export const chatImagesRelations = relations(chatImages, ({ one }) => ({
   chatMessage: one(chatMessages, {
      fields: [chatImages.messageId],
      references: [chatMessages.messageId],
   }),
   image: one(cloudinaryImage, {
      fields: [chatImages.cloudId],
      references: [cloudinaryImage.cloudId],
   }),
}));

export const messages = sqliteTable("messages", {
   id: integer("id").primaryKey(),
   userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
   message: text("message").notNull(),
   dateTime: timestamp("date_time")
      .notNull()
      .$defaultFn(() => new Date()),
});

export const messagesRelations = relations(messages, ({ one, many }) => ({
   likes: many(messageLikes),
   replies: many(messageReplies, { relationName: "message" }),
   user: one(user, {
      fields: [messages.userId],
      references: [user.id],
   }),
}));

export const messageLikes = sqliteTable(
   "message_likes",
   {
      messageId: integer("message_id")
         .notNull()
         .references(() => messages.id, { onDelete: "cascade" }),
      userId: text("user_id")
         .notNull()
         .references(() => user.id, { onDelete: "cascade" }),
      type: text("type").notNull(),
   },
   (table) => ({ pk: primaryKey({ columns: [table.messageId, table.userId] }) })
);

export const messageLikesRelations = relations(messageLikes, ({ one }) => ({
   message: one(messages, {
      fields: [messageLikes.messageId],
      references: [messages.id],
   }),
   user: one(user, {
      fields: [messageLikes.userId],
      references: [user.id],
   }),
}));

export const imageLikesRelations = relations(imageLikes, ({ one }) => ({
   cloudinaryImage: one(cloudinaryImage, {
      fields: [imageLikes.cloudId],
      references: [cloudinaryImage.cloudId],
   }),
   user: one(user, {
      fields: [imageLikes.userId],
      references: [user.id],
   }),
}));

export const messageReplies = sqliteTable(
   "message_replies",
   {
      messageId: integer("message_id")
         .notNull()
         .references(() => messages.id, { onDelete: "cascade" }),
      replyId: integer("reply_id")
         .notNull()
         .references(() => messages.id, { onDelete: "cascade" }),
   },
   (table) => ({ pk: primaryKey({ columns: [table.messageId, table.replyId] }) })
);

export const messageRepliesRelations = relations(messageReplies, ({ one }) => ({
   message: one(messages, {
      fields: [messageReplies.messageId],
      references: [messages.id],
      relationName: "message",
   }),
   reply: one(messages, {
      fields: [messageReplies.replyId],
      references: [messages.id],
      relationName: "reply",
   }),
}));

// Relations

export const externalUserRelations = relations(externalUser, ({ one }) => ({
   user: one(user, {
      fields: [externalUser.userId],
      references: [user.id],
   }),
}));

export const gata_userRelations = relations(user, ({ many, one }) => ({
   externalUsers: many(externalUser),
   roles: many(userRoles),
   contingents: many(contingent),
   responsibilityYears: many(responsibilityYear),
   gataReports: many(gataReport),
   primaryUser: one(externalUser, {
      fields: [user.primaryExternalUserId],
      references: [externalUser.id],
   }),
}));

export const gata_user_rolesRelations = relations(userRoles, ({ one }) => ({
   user: one(user, {
      fields: [userRoles.usersId],
      references: [user.id],
   }),
   role: one(role, {
      fields: [userRoles.roleId],
      references: [role.id],
   }),
}));

export const roleRelations = relations(role, ({ many }) => ({
   userRoles: many(userRoles),
}));

export const responsibility_noteRelations = relations(responsibilityNote, ({ one }) => ({
   responsibilityYear: one(responsibilityYear, {
      fields: [responsibilityNote.responsibilityYearId],
      references: [responsibilityYear.id],
   }),
}));

export const responsibility_yearRelations = relations(responsibilityYear, ({ one }) => ({
   note: one(responsibilityNote),
   user: one(user, {
      fields: [responsibilityYear.userId],
      references: [user.id],
   }),
   responsibility: one(responsibility, {
      fields: [responsibilityYear.responsibilityId],
      references: [responsibility.id],
   }),
}));

export const gataReportRelations = relations(gataReport, ({ one }) => ({
   user: one(user, {
      fields: [gataReport.createdBy],
      references: [user.id],
   }),
}));

export const cloudinaryImageRelations = relations(cloudinaryImage, ({ many }) => ({
   likes: many(imageLikes),
}));

export const contingentRelations = relations(contingent, ({ one }) => ({
   user: one(user, {
      fields: [contingent.userId],
      references: [user.id],
   }),
}));

export const responsibilityRelations = relations(responsibility, ({ many }) => ({
   responsibilityYears: many(responsibilityYear),
}));

export const gataEventRelations = relations(gataEvent, ({ one, many }) => ({
   createdByUser: one(user, { fields: [gataEvent.createdBy], references: [user.id] }),
   polls: many(eventPolls),
   organizers: many(eventOrganizer),
   messages: many(eventMessages),
}));

export const eventPollsRelations = relations(eventPolls, ({ one }) => ({
   event: one(gataEvent, { fields: [eventPolls.eventId], references: [gataEvent.id] }),
   poll: one(poll, { fields: [eventPolls.pollId], references: [poll.id] }),
}));

export const pollRelations = relations(poll, ({ many }) => ({
   pollOptions: many(pollOption),
   pollVotes: many(pollVote),
}));

export const pollOptionRelations = relations(pollOption, ({ one }) => ({
   poll: one(poll, { fields: [pollOption.pollId], references: [poll.id] }),
}));

export const pollVoteRelations = relations(pollVote, ({ one }) => ({
   poll: one(poll, { fields: [pollVote.pollId], references: [poll.id] }),
}));

export const eventOrganizersRelations = relations(eventOrganizer, ({ one }) => ({
   event: one(gataEvent, { fields: [eventOrganizer.eventId], references: [gataEvent.id] }),
   user: one(user, { fields: [eventOrganizer.userId], references: [user.id] }),
}));

export const eventParticipantsRelations = relations(eventParticipants, ({ one }) => ({
   event: one(gataEvent, { fields: [eventParticipants.eventId], references: [gataEvent.id] }),
   user: one(user, { fields: [eventParticipants.userId], references: [user.id] }),
}));
