import { listIdentityCalendarExpiries } from '../ems/identity/identity-calendar-expiries';
import type { NotificationsService } from '../notifications/notifications.service';
import type { PrismaService } from '../prisma/prisma.service';
import { CalendarService } from './calendar.service';

jest.mock('../ems/identity/identity-calendar-expiries', () => ({
  listIdentityCalendarExpiries: jest.fn(),
}));

describe('EMS expiry dates on the calendar', () => {
  const db = {
    employee: {
      findFirst: jest.fn().mockResolvedValue({ id: 'employee-1' }),
      findMany: jest.fn().mockResolvedValue([]),
    },
  } as unknown as PrismaService;
  const service = new CalendarService(db, {} as NotificationsService);
  const listExpiries = jest.mocked(listIdentityCalendarExpiries);

  beforeEach(() => {
    jest.spyOn(service, 'getEvents').mockResolvedValue({
      employeeId: 'employee-1', events: [], pendingInvitationsCount: 2,
    });
    jest.spyOn(service, 'getMonthVisits').mockResolvedValue({
      visits: [], requests: [], blocks: [], busyDates: [],
    });
  });

  it('requests the full scoped month and projects only calendar details for the expiry', async () => {
    const expiry = {
      id: 'ems-expiry:employee-1:drivingLicence', employeeId: 'employee-1', employeeName: 'Demo Driver',
      documentType: 'drivingLicence', documentLabel: 'Driving licence', expiryDate: '2028-02-29',
      documentNumber: 'private',
    } as const;
    listExpiries.mockResolvedValue([expiry]);

    const agenda = await service.getAgenda(2028, 2, 'user-1', 'org-1', 'HR');

    expect(listExpiries).toHaveBeenCalledWith(db, {
      userId: 'user-1', organizationId: 'org-1', roleLevel: 'HR',
    }, '2028-02-01', '2028-02-29');
    expect(agenda.items.filter(item => item.kind === 'IDENTITY_EXPIRY')).toEqual([{
      id: expiry.id, kind: 'IDENTITY_EXPIRY', title: 'Driving licence expiry · Demo Driver',
      startAt: '2028-02-29T00:00:00.000Z', endAt: '2028-02-29T23:59:59.999Z',
      allDay: true, color: 'TANGERINE',
      detail: {
        employeeId: 'employee-1', employeeName: 'Demo Driver', documentType: 'drivingLicence',
        documentLabel: 'Driving licence', expiryDate: '2028-02-29',
      },
    }]);
    expect(agenda.busyDates).toEqual([]);
  });

  it('preserves existing calendar items and metadata when there are no visible expiries', async () => {
    listExpiries.mockResolvedValue([]);

    const agenda = await service.getAgenda(2028, 12, 'user-1', 'org-1', 'EMPLOYEE');

    expect(agenda.items).toContainEqual(expect.objectContaining({ kind: 'HOLIDAY', id: 'holiday-2028-12-25' }));
    expect(agenda.items.some(item => item.kind === 'IDENTITY_EXPIRY')).toBe(false);
    expect(agenda).toMatchObject({ employeeId: 'employee-1', pendingInvitationsCount: 2, busyDates: [] });
  });
});
