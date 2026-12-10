"use client";

import { Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ColorPicker } from "@/components/ui/color-picker";
import { useConfirm } from "@/components/ui/confirm";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { ColorDot } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import type { ColorName, StudyItem, StudyItemKind, StudyItemStatus, StudySession, Subject } from "@/lib/database.types";
import { combineDateTime, toDateKey, toTimeInput, type DateKey } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { useDeleteStudyItem, useDeleteStudySession, useDeleteSubject, useSaveStudyItem, useSaveStudySession, useSaveSubject, useSubjects } from "@/lib/queries/study";
import { STUDY_KIND_LABEL } from "@/components/calendar/calendar-items";

function subjectOptions(subjects: Subject[]) {
  return [
    { value: "__none", label: "No subject" },
    ...subjects.filter((s) => !s.archived_at).map((s) => ({ value: s.id, label: s.name, icon: <ColorDot color={s.color} /> })),
  ];
}

export function StudyItemDialog({
  open,
  onOpenChange,
  item,
  defaultSubjectId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item?: StudyItem | null;
  defaultSubjectId?: string | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <StudyItemForm key={item?.id ?? "new"} item={item ?? null} defaultSubjectId={defaultSubjectId ?? null} onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function StudyItemForm({ item, defaultSubjectId, onDone }: { item: StudyItem | null; defaultSubjectId: string | null; onDone: () => void }) {
  const subjects = useSubjects().data ?? [];
  const save = useSaveStudyItem();
  const remove = useDeleteStudyItem();
  const confirm = useConfirm();
  const [title, setTitle] = useState(item?.title ?? "");
  const [kind, setKind] = useState<StudyItemKind>(item?.kind ?? "homework");
  const [subjectId, setSubjectId] = useState<string | null>(item?.subject_id ?? defaultSubjectId);
  const [dueDate, setDueDate] = useState<DateKey | null>(item?.due_date ?? null);
  const [dueTime, setDueTime] = useState(item?.due_time?.slice(0, 5) ?? "");
  const [status, setStatus] = useState<StudyItemStatus>(item?.status ?? "todo");
  const [grade, setGrade] = useState(item?.grade ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return setError("Give it a title, like Chapter 5 questions.");
    save.mutate({
      id: item?.id,
      values: {
        title: t,
        kind,
        subject_id: subjectId,
        due_date: dueDate,
        due_time: dueDate && dueTime ? dueTime : null,
        status,
        completed_at: status === "done" ? (item?.completed_at ?? new Date().toISOString()) : null,
        grade: grade.trim(),
        notes: notes.trim(),
      },
    });
    onDone();
  };

  return (
    <DialogContent
      title={item ? "Edit deadline" : "New deadline"}
      description={item ? undefined : "Homework, an exam, a project: anything with a due date."}
      footer={
        <>
          {item ? (
            <Button
              type="button"
              variant="danger-ghost"
              className="mr-auto"
              onClick={async () => {
                if (await confirm({ title: "Delete this?", description: "You can undo right after.", confirmLabel: "Delete", destructive: true })) {
                  remove.mutate(item);
                  onDone();
                }
              }}
            >
              <Trash2 /> Delete
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" form="study-item-form">
            {item ? "Save changes" : "Add"}
          </Button>
        </>
      }
    >
      <form id="study-item-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Title" htmlFor="si-title" error={error}>
          <Input id="si-title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus maxLength={200} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type">
            <Select
              aria-label="Type"
              value={kind}
              onValueChange={(v) => setKind(v as StudyItemKind)}
              options={(Object.keys(STUDY_KIND_LABEL) as StudyItemKind[]).map((k) => ({ value: k, label: STUDY_KIND_LABEL[k] }))}
            />
          </Field>
          <Field label="Subject">
            <Select aria-label="Subject" value={subjectId ?? "__none"} onValueChange={(v) => setSubjectId(v === "__none" ? null : v)} options={subjectOptions(subjects)} />
          </Field>
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label="Due">
            <DatePicker value={dueDate} onChange={setDueDate} />
          </Field>
          <Field label="Time">
            <Input type="time" aria-label="Due time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} disabled={!dueDate} className="w-[7.5rem]" />
          </Field>
        </div>
        <Field label="Status">
          <Segmented
            aria-label="Status"
            className="w-full"
            value={status}
            onChange={setStatus}
            options={[
              { value: "todo", label: "To do" },
              { value: "in_progress", label: "Working on it" },
              { value: "done", label: "Done" },
            ]}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
          <Field label="Grade or score">
            <Input value={grade} onChange={(e) => setGrade(e.target.value)} maxLength={20} placeholder="8/10, A, 92%" />
          </Field>
          <Field label="Notes">
            <Textarea autoGrow value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} className="min-h-10" placeholder="Pages, topics, what the teacher said" />
          </Field>
        </div>
      </form>
    </DialogContent>
  );
}

export function SessionDialog({
  open,
  onOpenChange,
  session,
  defaults,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  session?: StudySession | null;
  defaults?: { date?: DateKey; subjectId?: string | null };
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <SessionForm key={session?.id ?? "new"} session={session ?? null} defaults={defaults} onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function SessionForm({ session, defaults, onDone }: { session: StudySession | null; defaults?: { date?: DateKey; subjectId?: string | null }; onDone: () => void }) {
  const today = useToday();
  const subjects = useSubjects().data ?? [];
  const save = useSaveStudySession();
  const remove = useDeleteStudySession();
  const start = session ? new Date(session.starts_at) : null;
  const [title, setTitle] = useState(session?.title ?? "");
  const [subjectId, setSubjectId] = useState<string | null>(session?.subject_id ?? defaults?.subjectId ?? null);
  const [date, setDate] = useState<DateKey>(start ? toDateKey(start) : (defaults?.date ?? today));
  const [time, setTime] = useState(start ? toTimeInput(start) : "16:00");
  const [duration, setDuration] = useState(String(session?.duration_minutes ?? 45));
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const d = Number(duration);
    if (!Number.isFinite(d) || d < 5 || d > 720) return setError("Plan between 5 and 720 minutes.");
    save.mutate({
      id: session?.id,
      values: { title: title.trim(), subject_id: subjectId, starts_at: combineDateTime(date, time).toISOString(), duration_minutes: Math.round(d) },
    });
    onDone();
  };

  return (
    <DialogContent
      title={session ? "Edit study session" : "Plan a study session"}
      footer={
        <>
          {session ? (
            <Button
              type="button"
              variant="danger-ghost"
              className="mr-auto"
              onClick={() => {
                remove.mutate(session.id);
                onDone();
              }}
            >
              <Trash2 /> Delete
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" form="session-form">
            {session ? "Save changes" : "Plan session"}
          </Button>
        </>
      }
    >
      <form id="session-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Subject">
          <Select aria-label="Subject" value={subjectId ?? "__none"} onValueChange={(v) => setSubjectId(v === "__none" ? null : v)} options={subjectOptions(subjects)} />
        </Field>
        <Field label="What to study (optional)">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Revise chapter 3, practice test..." autoFocus />
        </Field>
        <div className="grid grid-cols-[1fr_auto_auto] gap-3">
          <Field label="Day">
            <DatePicker value={date} onChange={(v) => v && setDate(v)} allowClear={false} />
          </Field>
          <Field label="Start">
            <Input type="time" aria-label="Start time" value={time} onChange={(e) => e.target.value && setTime(e.target.value)} className="w-[7.5rem]" />
          </Field>
          <Field label="Minutes" error={error}>
            <Input type="number" min={5} max={720} step={5} aria-label="Duration in minutes" value={duration} onChange={(e) => setDuration(e.target.value)} className="w-24" />
          </Field>
        </div>
      </form>
    </DialogContent>
  );
}

export function SubjectDialog({ open, onOpenChange, subject }: { open: boolean; onOpenChange: (o: boolean) => void; subject?: Subject | null }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <SubjectForm key={subject?.id ?? "new"} subject={subject ?? null} onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function SubjectForm({ subject, onDone }: { subject: Subject | null; onDone: () => void }) {
  const save = useSaveSubject();
  const remove = useDeleteSubject();
  const confirm = useConfirm();
  const [name, setName] = useState(subject?.name ?? "");
  const [color, setColor] = useState<ColorName>(subject?.color ?? "indigo");
  const [goal, setGoal] = useState(subject ? String(Math.round(subject.weekly_goal_minutes / 60 * 10) / 10) : "2");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setError("Name the subject.");
    const hours = Number(goal.replace(",", "."));
    if (!Number.isFinite(hours) || hours < 0 || hours > 168) return setError("Weekly goal must be between 0 and 168 hours.");
    save.mutate({ id: subject?.id, values: { name: n, color, weekly_goal_minutes: Math.round(hours * 60) } });
    onDone();
  };

  return (
    <DialogContent
      title={subject ? "Edit subject" : "New subject"}
      size="sm"
      footer={
        <>
          {subject ? (
            <Button
              type="button"
              variant="danger-ghost"
              className="mr-auto"
              onClick={async () => {
                if (
                  await confirm({
                    title: `Delete ${subject.name}?`,
                    description: "Deadlines and sessions stay, without a subject. Logged study time stays too.",
                    confirmLabel: "Delete subject",
                    destructive: true,
                  })
                ) {
                  remove.mutate(subject.id);
                  onDone();
                }
              }}
            >
              <Trash2 /> Delete
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" form="subject-form">
            {subject ? "Save changes" : "Add subject"}
          </Button>
        </>
      }
    >
      <form id="subject-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Name" htmlFor="subject-name" error={error}>
          <Input id="subject-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={60} placeholder="Math, Physics, English..." />
        </Field>
        <Field label="Weekly study goal (hours)" hint="Set 0 to track time without a goal.">
          <Input inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} />
        </Field>
        <Field label="Color">
          <ColorPicker value={color} onChange={setColor} />
        </Field>
      </form>
    </DialogContent>
  );
}
