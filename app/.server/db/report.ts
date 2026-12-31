import { desc, eq, sql, and } from "drizzle-orm";

import { db } from "db/config.server";
import { gataReport } from "db/schema";
import { ReportType } from "~/types/GataReport.type";
import { getDateInNorway, getDateWithTimeZone } from "~/utils/date.utils";
import type { ReportSchema } from "~/utils/formSchema";

import type { User } from "./user";

export const getReportsSimple = async (reportType: ReportType) => {
   return await db
      .select({ id: gataReport.id, title: gataReport.title, description: gataReport.description })
      .from(gataReport)
      .where(and(eq(gataReport.type, reportType), eq(gataReport.isDeleted, false)))
      .orderBy(desc(gataReport.createdDate))
      .limit(50);
};

export const getReportsWithContent = async (reportType: ReportType) => {
   return await db
      .select({
         id: gataReport.id,
         title: gataReport.title,
         description: gataReport.description,
         content: gataReport.content,
         createdBy: gataReport.createdBy,
         lastModifiedDate: gataReport.lastModifiedDate,
      })
      .from(gataReport)
      .where(and(eq(gataReport.type, reportType), eq(gataReport.isDeleted, false)))
      .orderBy(desc(gataReport.createdDate))
      .limit(50);
};

export const getRecentNews = async (limit: number) => {
   const news = await db
      .select({ id: gataReport.id, title: gataReport.title, dateTime: gataReport.createdDate })
      .from(gataReport)
      .where(and(eq(gataReport.type, ReportType.NEWS), eq(gataReport.isDeleted, false)))
      .orderBy(desc(gataReport.createdDate))
      .limit(limit);
   return news.map((report) => ({ type: "news" as const, ...report }));
};

/** One item per document, with its latest change */
export const getRecentDocuments = async (limit: number) => {
   const documents = await db
      .select({
         id: gataReport.id,
         title: gataReport.title,
         createdDate: gataReport.createdDate,
         dateTime: gataReport.lastModifiedDate,
      })
      .from(gataReport)
      .where(and(eq(gataReport.type, ReportType.DOCUMENT), eq(gataReport.isDeleted, false)))
      .orderBy(desc(gataReport.lastModifiedDate))
      .limit(limit);
   return documents.map(({ createdDate, ...document }) => ({
      type: "document" as const,
      ...document,
      // The content is written after the document is created, so changes on the first day are part of making it
      isNew: getDay(createdDate) === getDay(document.dateTime),
   }));
};

const getDay = (dateTime: string) => getDateInNorway(getDateWithTimeZone(dateTime));

export const getReportSimple = async (reportId: string) => {
   const [result] = await db
      .select({
         id: gataReport.id,
         title: gataReport.title,
         description: gataReport.description,
         type: gataReport.type,
      })
      .from(gataReport)
      .where(eq(gataReport.id, reportId))
      .limit(1);
   return { ...result, type: ReportType[result.type] };
};

export const getReport = async (reportId: string) => {
   const [result] = await db
      .select({
         id: gataReport.id,
         title: gataReport.title,
         description: gataReport.description,
         lastModifiedBy: gataReport.lastModifiedBy,
         content: gataReport.content,
         lastModifiedDate: gataReport.lastModifiedDate,
         createdBy: gataReport.createdBy,
         type: gataReport.type,
      })
      .from(gataReport)
      .where(eq(gataReport.id, reportId))
      .limit(1);
   return { ...result, type: ReportType[result.type] };
};

export const insertReport = async (values: ReportSchema, loggedInUser: User) => {
   return await db
      .insert(gataReport)
      .values({
         ...values,
         type: ReportType[values.type],
         createdBy: loggedInUser.id,
         lastModifiedBy: loggedInUser.name,
      })
      .returning();
};

export const updateReport = async (reportId: string, values: ReportSchema, loggedInUser: User) => {
   await db
      .update(gataReport)
      .set({
         ...values,
         type: ReportType[values.type],
         lastModifiedBy: loggedInUser.name,
         lastModifiedDate: sql`(CURRENT_TIMESTAMP)`,
      })
      .where(eq(gataReport.id, reportId));
};

export const deleteReport = async (reportId: string) => {
   await db.update(gataReport).set({ isDeleted: true }).where(eq(gataReport.id, reportId));
};

export const updateReportContent = async (reportId: string, content: string, loggedInUser: User) => {
   await db
      .update(gataReport)
      .set({
         content,
         lastModifiedBy: loggedInUser.name,
         lastModifiedDate: sql`(CURRENT_TIMESTAMP)`,
      })
      .where(eq(gataReport.id, reportId));
};
