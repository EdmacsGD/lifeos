"use client";

import { addDays } from "date-fns";
import { useMemo } from "react";
import type { CalendarEvent, StudyItem, StudySession, Task } from "@/lib/database.types";
import { combineDateTime, fromDateKey, toDateKey, type DateKey } from "@/lib/dates";
import { useEventsInRange } from "@/lib/queries/events";
import { useStudyItems, useStudySessions, useSubjects } from "@/lib/queries/study";
import { useActiveTasks, useTaskLists } from "@/lib/queries/tasks";
import { expandOccurrences, type Occurrence } from "@/lib/recurrence";

export type CalItem = {
  key: string;
  kind: "event" | "task" | "study-item" | "study-session";
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  color: string;
  done?: boolean;
  location?: string;
  occurrence?: Occurrence;
  event?: CalendarEvent;
  task?: Task;
  studyItem?: StudyItem;
  session?: StudySession;
};

export const STUDY_KIND_LABEL: Record<StudyItem["kind"], string> = {
  homework: "Homework",
  assignment: "Assignment",
  exam: "Exam",
  quiz: "Quiz",
  project: "Project",
  reading: "Reading",
};

/** Merges events, tasks with due dates and study plans into one list for a date range. */
export function useCalendarItems(rangeStart: Date, rangeEnd: Date, show: { tasks: boolean; study: boolean }) {
  const events = useEventsInRange(rangeStart, rangeEnd);
  const tasks = useActiveTasks();
  const lists = useTaskLists();
  const studyItems = useStudyItems();
  const subjects = useSubjects();
  const sessions = useStudySessions(rangeStart.toISOString(), rangeEnd.toISOString());

  const fromMs = rangeStart.getTime();
  const toMs = rangeEnd.getTime();
  const items = useMemo(() => {
    const rangeStart = new Date(fromMs);
    const rangeEnd = new Date(toMs);
    const out: CalItem[] = [];
    for (const o of expandOccurrences(events.data ?? [], rangeStart, rangeEnd)) {
      out.push({
        key: o.key,
        kind: "event",
        title: o.event.title,
        start: o.start,
        end: o.end,
        allDay: o.allDay,
        color: o.event.color,
        location: o.event.location,
        occurrence: o,
        event: o.event,
      });
    }
    const fromKey = toDateKey(rangeStart);
    const toKey = toDateKey(rangeEnd);
    const inRange = (key: DateKey | null): key is DateKey => Boolean(key && key >= fromKey && key < toKey);

    if (show.tasks) {
      const listColor = new Map((lists.data ?? []).map((l) => [l.id, l.color]));
      for (const t of tasks.data ?? []) {
        if (t.parent_id || t.completed_at || !inRange(t.due_date)) continue;
        const start = fromDateKey(t.due_date);
        out.push({
          key: `task:${t.id}`,
          kind: "task",
          title: t.title,
          start,
          end: addDays(start, 1),
          allDay: true,
          color: (t.list_id && listColor.get(t.list_id)) || "slate",
          task: t,
        });
      }
    }
    if (show.study) {
      const subjectColor = new Map((subjects.data ?? []).map((s) => [s.id, s.color]));
      for (const s of studyItems.data ?? []) {
        if (!inRange(s.due_date)) continue;
        const timed = Boolean(s.due_time);
        const start = timed ? combineDateTime(s.due_date, s.due_time!.slice(0, 5)) : fromDateKey(s.due_date);
        out.push({
          key: `study-item:${s.id}`,
          kind: "study-item",
          title: `${STUDY_KIND_LABEL[s.kind]}: ${s.title}`,
          start,
          end: timed ? new Date(start.getTime() + 60 * 60_000) : addDays(start, 1),
          allDay: !timed,
          color: (s.subject_id && subjectColor.get(s.subject_id)) || "indigo",
          done: s.status === "done",
          studyItem: s,
        });
      }
      for (const s of sessions.data ?? []) {
        const start = new Date(s.starts_at);
        out.push({
          key: `session:${s.id}`,
          kind: "study-session",
          title: s.title || "Study session",
          start,
          end: new Date(start.getTime() + s.duration_minutes * 60_000),
          allDay: false,
          color: (s.subject_id && subjectColor.get(s.subject_id)) || "indigo",
          done: Boolean(s.completed_at),
          session: s,
        });
      }
    }
    out.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime());
    return out;
  }, [events.data, tasks.data, lists.data, studyItems.data, subjects.data, sessions.data, show.tasks, show.study, fromMs, toMs]);

  return {
    items,
    isPending: events.isPending,
    isError: events.isError,
    refetch: events.refetch,
  };
}

/** Items that touch a given local day. */
export function itemsOnDay(items: readonly CalItem[], key: DateKey) {
  const start = fromDateKey(key);
  const end = addDays(start, 1);
  return items.filter((i) => i.start < end && i.end > start);
}
