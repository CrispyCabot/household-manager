import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Household, Member, NotificationChannel, QuietHours } from '@hhm/shared';
import type { PushTarget } from './db/pushTokens.js';
import type { PushMessage, PushResult } from './push/fcm.js';

const sendMock = vi.fn(async () => ({}));

vi.mock('@aws-sdk/client-sesv2', () => {
  class SESv2Client {
    send = sendMock;
  }
  class SendEmailCommand {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }
  return { SESv2Client, SendEmailCommand };
});

const listMembersMock = vi.fn<() => Promise<Member[]>>();
const loadHouseholdMock = vi.fn<() => Promise<Household | null>>();

vi.mock('./db/households.js', () => ({
  listMembers: (...args: unknown[]) => listMembersMock(...(args as [])),
  loadHousehold: (...args: unknown[]) => loadHouseholdMock(...(args as [])),
}));

const queryAllPagesMock = vi.fn<() => Promise<Record<string, unknown>[]>>();
const listAlertsMock = vi.fn<() => Promise<unknown[]>>(async () => []);
const snoozeTaskMock = vi.fn(async () => ({}));

vi.mock('./db/tasks.js', () => ({
  queryAllPages: (...args: unknown[]) => queryAllPagesMock(...(args as [])),
  listAlertsForHousehold: (...args: unknown[]) => listAlertsMock(...(args as [])),
  snoozeTask: (...args: unknown[]) => snoozeTaskMock(...(args as [])),
}));

vi.mock('./google/taskSync.js', () => ({
  reconcilePendingCalendarSyncs: vi.fn(async () => {}),
}));

const notifyViaMock = vi.fn<(sub: string) => Promise<NotificationChannel>>(async () => 'email');
const QUIET_OFF: QuietHours = { enabled: false, start: '22:00', end: '06:00' };
const quietHoursMock = vi.fn<(sub: string) => Promise<QuietHours>>(async () => QUIET_OFF);
vi.mock('./db/profiles.js', () => ({
  getNotifyVia: (sub: string) => notifyViaMock(sub),
  getClock: async () => '12h',
  getQuietHours: (sub: string) => quietHoursMock(sub),
}));

const phone = (token: string): PushTarget => ({ token, actionButtons: false });
const listPushTokensMock = vi.fn<(sub: string) => Promise<PushTarget[]>>(async () => []);
const removePushTokenMock = vi.fn(async () => {});
vi.mock('./db/pushTokens.js', () => ({
  listPushTokens: (sub: string) => listPushTokensMock(sub),
  removePushToken: (...args: unknown[]) => removePushTokenMock(...(args as [])),
}));

const sendPushMock = vi.fn<(target: PushTarget, message: PushMessage) => Promise<PushResult>>(async () => 'sent');
vi.mock('./push/fcm.js', () => ({
  sendPush: (target: PushTarget, message: PushMessage) => sendPushMock(target, message),
}));

process.env.WEB_DOMAIN = 'example.com';
process.env.TABLE_NAME = 'test-table';

const HID = 'hh-1';
const BID = 'brd-1';
const memberA: Member = { sub: 'user-a', email: 'a@example.com', joinedAt: '2026-01-01T00:00:00.000Z' };
const memberB: Member = { sub: 'user-b', email: 'b@example.com', joinedAt: '2026-01-01T00:00:00.000Z' };
const memberC: Member = { sub: 'user-c', email: 'c@example.com', joinedAt: '2026-01-01T00:00:00.000Z' };

function rawTask(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'tsk-default',
    householdId: HID,
    boardId: BID,
    title: 'Unassigned task',
    description: '',
    dueAt: '2026-01-01T00:00:00.000Z',
    recurrence: null,
    leadTimeDays: 0,
    notifyTimeOfDay: null,
    renotifyIntervalHours: 24,
    notify: { inApp: true, email: true },
    assigneeId: null,
    status: 'active',
    snoozedUntil: null,
    dismissed: false,
    notifyAfter: '2026-01-01T00:00:00.000Z',
    lastCompletedAt: null,
    lastCompletedBy: null,
    syncToCalendar: false,
    calendarId: null,
    colorId: null,
    googleEventId: null,
    googleCalendarId: null,
    syncState: 'ok',
    syncError: null,
    createdBy: memberA.sub,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 1,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  notifyViaMock.mockResolvedValue('email');
  quietHoursMock.mockResolvedValue(QUIET_OFF);
  listAlertsMock.mockResolvedValue([]);
  listPushTokensMock.mockResolvedValue([]);
  sendPushMock.mockResolvedValue('sent');
  loadHouseholdMock.mockResolvedValue({
    id: HID,
    name: 'Test House',
    createdBy: memberA.sub,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 1,
  });
});

// Each entry in `sendMock.mock.calls` is the *argument list* of one call
// (i.e. `[command]`), not the command itself — these unwrap that.
function toAddress(call: unknown[]): string {
  return (call[0] as { input: { Destination: { ToAddresses: string[] } } }).input.Destination.ToAddresses[0]!;
}

function textBody(call: unknown[]): string {
  return (call[0] as { input: { Content: { Simple: { Body: { Text: { Data: string } } } } } }).input.Content.Simple
    .Body.Text.Data;
}

describe('reminder digest targeting by assignee', () => {
  it('sends an unassigned task to every member of the household', async () => {
    listMembersMock.mockResolvedValue([memberA, memberB]);
    queryAllPagesMock.mockResolvedValue([rawTask({ id: 'tsk-unassigned', title: 'Take out trash', assigneeId: null })]);

    const { handler } = await import('./reminder.js');
    const result = await handler();

    expect(result.tasksNotified).toBe(1);
    expect(sendMock).toHaveBeenCalledTimes(2);
    const recipients = sendMock.mock.calls.map(toAddress).sort();
    expect(recipients).toEqual([memberA.email, memberB.email].sort());
  });

  it('sends an assigned task only to that member, not the rest of the household', async () => {
    listMembersMock.mockResolvedValue([memberA, memberB]);
    queryAllPagesMock.mockResolvedValue([
      rawTask({ id: 'tsk-assigned', title: 'Pay the mortgage', assigneeId: memberB.sub }),
    ]);

    const { handler } = await import('./reminder.js');
    await handler();

    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(toAddress(sendMock.mock.calls[0]!)).toBe(memberB.email);
  });

  it('a member with nothing unassigned and nothing assigned to them gets no digest at all', async () => {
    listMembersMock.mockResolvedValue([memberA, memberB, memberC]);
    queryAllPagesMock.mockResolvedValue([
      rawTask({ id: 'tsk-assigned', title: 'Pay the mortgage', assigneeId: memberB.sub }),
    ]);

    const { handler } = await import('./reminder.js');
    await handler();

    expect(sendMock).toHaveBeenCalledTimes(1);
    const recipients = sendMock.mock.calls.map(toAddress);
    expect(recipients).not.toContain(memberA.email);
    expect(recipients).not.toContain(memberC.email);
    expect(recipients).toContain(memberB.email);
  });

  it('combines an assigned task and an unassigned task correctly per member', async () => {
    listMembersMock.mockResolvedValue([memberA, memberB]);
    queryAllPagesMock.mockResolvedValue([
      rawTask({ id: 'tsk-unassigned', title: 'Take out trash', assigneeId: null }),
      rawTask({ id: 'tsk-assigned', title: 'Pay the mortgage', assigneeId: memberB.sub }),
    ]);

    const { handler } = await import('./reminder.js');
    await handler();

    expect(sendMock).toHaveBeenCalledTimes(2);
    const forA = sendMock.mock.calls.find((c) => toAddress(c) === memberA.email);
    const forB = sendMock.mock.calls.find((c) => toAddress(c) === memberB.email);
    expect(forA).toBeDefined();
    expect(forB).toBeDefined();
    expect(textBody(forA!)).toContain('Take out trash');
    expect(textBody(forA!)).not.toContain('Pay the mortgage');
    expect(textBody(forB!)).toContain('Take out trash');
    expect(textBody(forB!)).toContain('Pay the mortgage');
  });

  it('still snoozes every due task forward, whether or not it was assigned', async () => {
    listMembersMock.mockResolvedValue([memberA, memberB]);
    queryAllPagesMock.mockResolvedValue([
      rawTask({ id: 'tsk-unassigned', title: 'Take out trash', assigneeId: null }),
      rawTask({ id: 'tsk-assigned', title: 'Pay the mortgage', assigneeId: memberB.sub }),
    ]);

    const { handler } = await import('./reminder.js');
    await handler();

    const snoozedIds = snoozeTaskMock.mock.calls.map((c) => (c as unknown[])[2]);
    expect(snoozedIds).toEqual(expect.arrayContaining(['tsk-unassigned', 'tsk-assigned']));
  });
});

describe('reminder channel per member', () => {
  const task = rawTask({ id: 'tsk-1', title: 'Take out trash' });

  it('sends only a phone notification to someone who picked the app', async () => {
    listMembersMock.mockResolvedValue([memberA]);
    queryAllPagesMock.mockResolvedValue([task]);
    notifyViaMock.mockResolvedValue('app');
    listPushTokensMock.mockResolvedValue([phone('phone-1')]);

    const { handler } = await import('./reminder.js');
    const result = await handler();

    expect(sendMock).not.toHaveBeenCalled();
    expect(sendPushMock).toHaveBeenCalledWith(phone('phone-1'), {
      title: 'Take out trash',
      body: 'Test House · due Jan 1',
      path: `/households/${HID}/boards/${BID}/tasks/tsk-1`,
      task: { householdId: HID, boardId: BID, taskId: 'tsk-1' },
    });
    expect(result.delivered).toBe(true);
    expect(snoozeTaskMock).toHaveBeenCalled();
  });

  it('sends both to someone who picked both', async () => {
    listMembersMock.mockResolvedValue([memberA]);
    queryAllPagesMock.mockResolvedValue([task]);
    notifyViaMock.mockResolvedValue('both');
    listPushTokensMock.mockResolvedValue([phone('phone-1'), phone('phone-2')]);

    const { handler } = await import('./reminder.js');
    await handler();

    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendPushMock).toHaveBeenCalledTimes(2);
  });

  it('sends nothing to someone who picked none, and does not snooze', async () => {
    listMembersMock.mockResolvedValue([memberA]);
    queryAllPagesMock.mockResolvedValue([task]);
    notifyViaMock.mockResolvedValue('none');

    const { handler } = await import('./reminder.js');
    const result = await handler();

    expect(sendMock).not.toHaveBeenCalled();
    expect(sendPushMock).not.toHaveBeenCalled();
    expect(result.delivered).toBe(false);
    expect(snoozeTaskMock).not.toHaveBeenCalled();
  });

  it('summarizes several tasks on one board in one notification that opens the board', async () => {
    listMembersMock.mockResolvedValue([memberA]);
    queryAllPagesMock.mockResolvedValue([task, rawTask({ id: 'tsk-2', title: 'Water plants' })]);
    notifyViaMock.mockResolvedValue('app');
    listPushTokensMock.mockResolvedValue([phone('phone-1')]);

    const { handler } = await import('./reminder.js');
    await handler();

    expect(sendPushMock).toHaveBeenCalledWith(phone('phone-1'), {
      title: '2 tasks need attention',
      body: 'Take out trash, Water plants',
      path: `/households/${HID}/boards/${BID}`,
    });
  });

  it('opens the home page when the tasks are on different boards', async () => {
    listMembersMock.mockResolvedValue([memberA]);
    queryAllPagesMock.mockResolvedValue([task, rawTask({ id: 'tsk-2', boardId: 'brd-2', title: 'Water plants' })]);
    notifyViaMock.mockResolvedValue('app');
    listPushTokensMock.mockResolvedValue([phone('phone-1')]);

    const { handler } = await import('./reminder.js');
    await handler();

    expect(sendPushMock.mock.calls[0]![1].path).toBe('/');
  });

  it('forgets a phone Firebase no longer knows', async () => {
    listMembersMock.mockResolvedValue([memberA]);
    queryAllPagesMock.mockResolvedValue([task]);
    notifyViaMock.mockResolvedValue('app');
    listPushTokensMock.mockResolvedValue([phone('old-phone')]);
    sendPushMock.mockResolvedValue('stale');

    const { handler } = await import('./reminder.js');
    const result = await handler();

    expect(removePushTokenMock).toHaveBeenCalledWith(memberA.sub, 'old-phone');
    expect(result.delivered).toBe(false);
  });
});

describe('reminder snooze pacing', () => {
  it('snoozes from the top of the hour so the next hourly run still sees the task', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-17T20:00:18.848Z'));
    try {
      listMembersMock.mockResolvedValue([memberA]);
      queryAllPagesMock.mockResolvedValue([rawTask({ id: 'tsk-1', title: 'Test task' })]);

      const { handler } = await import('./reminder.js');
      await handler();

      expect(snoozeTaskMock).toHaveBeenCalledWith(HID, expect.any(String), 'tsk-1', expect.any(Number), '2026-11-17T20:00:00.000Z');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('reminder quiet hours', () => {
  const nightly: QuietHours = { enabled: true, start: '22:00', end: '06:00' };

  async function runAt(iso: string, event?: { householdId: string }) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(iso));
    try {
      const { handler } = await import('./reminder.js');
      return await handler(event);
    } finally {
      vi.useRealTimers();
    }
  }

  it('holds reminders and leaves the task unsnoozed while everyone is in quiet hours', async () => {
    listMembersMock.mockResolvedValue([memberA, memberB]);
    queryAllPagesMock.mockResolvedValue([rawTask({ id: 'tsk-1' })]);
    quietHoursMock.mockResolvedValue(nightly);

    const result = await runAt('2026-12-07T04:00:05.000Z');

    expect(sendMock).not.toHaveBeenCalled();
    expect(snoozeTaskMock).not.toHaveBeenCalled();
    expect(result.delivered).toBe(false);
  });

  it('sends held reminders on the first run after the window ends', async () => {
    listMembersMock.mockResolvedValue([memberA]);
    queryAllPagesMock.mockResolvedValue([rawTask({ id: 'tsk-1' })]);
    quietHoursMock.mockResolvedValue(nightly);

    await runAt('2026-12-07T11:00:05.000Z');

    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(snoozeTaskMock).toHaveBeenCalledTimes(1);
  });

  it('still reaches members whose quiet hours have not started', async () => {
    listMembersMock.mockResolvedValue([memberA, memberB]);
    queryAllPagesMock.mockResolvedValue([rawTask({ id: 'tsk-1' })]);
    quietHoursMock.mockImplementation(async (sub) => (sub === memberA.sub ? nightly : QUIET_OFF));

    await runAt('2026-12-07T04:00:05.000Z');

    expect(sendMock.mock.calls.map(toAddress)).toEqual([memberB.email]);
    expect(snoozeTaskMock).toHaveBeenCalledTimes(1);
  });

  it('holds phone notifications too', async () => {
    listMembersMock.mockResolvedValue([memberA]);
    queryAllPagesMock.mockResolvedValue([rawTask({ id: 'tsk-1' })]);
    notifyViaMock.mockResolvedValue('both');
    listPushTokensMock.mockResolvedValue([phone('phone-1')]);
    quietHoursMock.mockResolvedValue(nightly);

    await runAt('2026-12-07T04:00:05.000Z');

    expect(sendPushMock).not.toHaveBeenCalled();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('lets Notify now through during quiet hours', async () => {
    listMembersMock.mockResolvedValue([memberA]);
    listAlertsMock.mockResolvedValue([{ ...rawTask({ id: 'tsk-1' }), notify: { inApp: true, email: true } }]);
    quietHoursMock.mockResolvedValue(nightly);

    const result = await runAt('2026-12-07T04:00:05.000Z', { householdId: HID });

    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(result.delivered).toBe(true);
  });
});

describe('reminder email links', () => {
  it('links each task straight to its page in the app', async () => {
    listMembersMock.mockResolvedValue([memberA]);
    queryAllPagesMock.mockResolvedValue([rawTask({ id: 'tsk-1', title: 'Take out trash' })]);

    const { handler } = await import('./reminder.js');
    await handler();

    const input = ((sendMock.mock.calls[0] as unknown[])[0] as { input: { Content: { Simple: { Body: { Html: { Data: string } } } } } }).input;
    const html = input.Content.Simple.Body.Html.Data;
    expect(html).toContain(`https://example.com/households/${HID}/boards/`);
    expect(html).toContain('/tasks/tsk-1');
    expect(html).not.toContain('/actions/');
  });
});
