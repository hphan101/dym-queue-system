import { useMemo } from 'react';
import { type RosterAssignment, type RosterSchedule } from '../data/rosterService';
import { useRosterData } from '../data/useRosterData';

/** Who already works on the campaign's date, across clinic rooms and other campaigns. */
export function useSameDayConflicts(campaign: RosterSchedule) {
  const { schedules, assignments, dailyRoomOverrides, roomMap } = useRosterData();

  const sameDayScheduleMap = useMemo(() => {
    const map = new Map<string, RosterSchedule>();
    for (const sched of schedules) {
      if (sched.schedule_date === campaign.schedule_date) {
        map.set(sched.id, sched);
      }
    }
    return map;
  }, [schedules, campaign]);

  const sameDayAssignmentsByPerson = useMemo(() => {
    const map = new Map<string, RosterAssignment[]>();
    for (const item of assignments) {
      const sched = sameDayScheduleMap.get(item.schedule_id);
      if (!sched) continue;

      // Skip assignments belonging to hidden Insite rooms on that day
      if (sched.schedule_type === 'insite' && item.room_id) {
        const isHiddenRoom = dailyRoomOverrides.some(
          (o) =>
            o.schedule_date === sched.schedule_date &&
            o.branch_code === sched.branch_code &&
            o.override_type === 'hide' &&
            o.room_id === item.room_id,
        );
        if (isHiddenRoom) continue;
      }

      const list = map.get(item.personnel_id) ?? [];
      list.push(item);
      map.set(item.personnel_id, list);
    }
    return map;
  }, [assignments, dailyRoomOverrides, sameDayScheduleMap]);

  const getConflictLocationLabel = (assign: RosterAssignment): string => {
    const sched = sameDayScheduleMap.get(assign.schedule_id);
    if (!sched) return assign.position_label || 'Ca khác';

    if (sched.schedule_type === 'insite') {
      const branchShort = sched.branch_code === 'q7' ? 'D7' : 'D1';
      let roomName = assign.position_label || 'Phòng khám';
      if (assign.room_id) {
        roomName = roomMap.get(assign.room_id)?.room_name || roomName;
      } else if (assign.daily_override_id) {
        const ov = dailyRoomOverrides.find(
          (o) => o.id === assign.daily_override_id,
        );
        if (ov?.custom_room_name) roomName = ov.custom_room_name;
      }
      return `${roomName} (${branchShort})`;
    }

    if (sched.id === campaign.id) {
      return assign.position_label || 'Trong đoàn';
    }

    const pos = assign.position_label || 'Đoàn khác';
    const company = sched.company_name || sched.campaign_code || 'Onsite';
    return `${pos} (${company})`;
  };

  return { sameDayAssignmentsByPerson, getConflictLocationLabel };
}
