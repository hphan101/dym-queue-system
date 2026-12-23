import { useState } from 'react';
import { type OnsiteScheduleInput, type RosterSchedule } from '../data/rosterService';
import { useRosterData } from '../data/useRosterData';
import { validatePositionList, type CampaignTemplates, type CampaignType } from './campaignTemplates';
import { buildMultiDayCampaigns } from './onsiteCalendar';

/** State and saving for the create / edit / clone campaign dialog. */
export function useCampaignForm({
  allOnsiteCampaigns,
  selectedCampaign,
  campaignTemplates,
  defaultType,
  loadTemplates,
  openCampaign,
  onCreated,
  onCloned,
}: {
  allOnsiteCampaigns: RosterSchedule[];
  selectedCampaign: RosterSchedule | null;
  campaignTemplates: CampaignTemplates;
  defaultType: CampaignType;
  loadTemplates: () => Promise<CampaignTemplates>;
  openCampaign: (campaign?: RosterSchedule) => void;
  onCreated: () => void;
  onCloned: (campaign: RosterSchedule, skippedNames: string[]) => void;
}) {
  const {
    selectedBranch,
    selectedDate,
    assignments,
    showNotice,
    setErrorMessage,
    upsertCampaign,
    createCampaigns,
    cloneCampaign,
  } = useRosterData();

  const [isCampaignModalOpen, setIsCampaignModalOpen] = useState(false);
  const [campaignModalMode, setCampaignModalMode] = useState<
    'create' | 'edit' | 'clone'
  >('create');
  const [cloneSourceCampaign, setCloneSourceCampaign] =
    useState<RosterSchedule | null>(null);
  const [startFromTemplate, setStartFromTemplate] = useState(true);
  const [copyAssignmentsOnClone, setCopyAssignmentsOnClone] = useState(true);
  const [campaignForm, setCampaignForm] = useState<OnsiteScheduleInput>({
    id: null,
    schedule_type: 'onsite_exam',
    branch_code: 'q1',
    schedule_date: selectedDate,
    campaign_code: '',
    company_name: '',
    contact_person: '',
    company_address: '',
    sales_person: '',
    departure_address: '',
    notes: '',
    default_allowance: 0,
    position_list: [],
  });
  const [campaignDates, setCampaignDates] = useState<string[]>([selectedDate]);
  const [campaignFormError, setCampaignFormError] = useState('');
  const [createSetupTogether, setCreateSetupTogether] = useState(false);
  const [setupDates, setSetupDates] = useState<string[]>([]);
  const [setupPositions, setSetupPositions] = useState<string[]>([]);

  const buildNextCampaignCode = (dateStr: string) => {
    // Highest number in use + 1: counting campaigns would reuse a number after a deletion.
    const lastNumber = Math.max(
      0,
      ...allOnsiteCampaigns.map((c) =>
        Number(/^DOAN-\d{8}-(\d+)/i.exec(c.campaign_code ?? '')?.[1] ?? 0),
      ),
    );
    return `DOAN-${dateStr.replace(/-/g, '')}-${String(lastNumber + 1).padStart(3, '0')}`;
  };

  const openCreateCampaignModal = async (date = selectedDate) => {
    let templates: CampaignTemplates;
    try {
      templates = await loadTemplates();
    } catch (cause) {
      setErrorMessage(
        cause instanceof Error ? cause.message : 'Không tải được vị trí mẫu.',
      );
      return;
    }
    setCampaignModalMode('create');
    setCampaignFormError('');
    setCampaignDates([date]);
    setCreateSetupTogether(false);
    setSetupDates([]);
    setSetupPositions([...templates.setup]);
    setCloneSourceCampaign(null);
    setStartFromTemplate(true);
    setCampaignForm({
      id: null,
      schedule_type: defaultType,
      branch_code: selectedBranch,
      schedule_date: date,
      campaign_code: buildNextCampaignCode(date),
      company_name: '',
      contact_person: '',
      company_address: '',
      sales_person: '',
      departure_address: '',
      notes: '',
      default_allowance: 0,
      position_list: [...templates[defaultType]],
    });
    setIsCampaignModalOpen(true);
  };

  const openEditCampaignModal = (campaign: RosterSchedule) => {
    setCampaignFormError('');
    setCampaignModalMode('edit');
    setCloneSourceCampaign(null);
    setCampaignForm({
      id: campaign.id,
      schedule_type:
        campaign.schedule_type as OnsiteScheduleInput['schedule_type'],
      branch_code: campaign.branch_code,
      schedule_date: campaign.schedule_date,
      campaign_code: campaign.campaign_code ?? '',
      company_name: campaign.company_name,
      contact_person: campaign.contact_person,
      company_address: campaign.company_address,
      position_order_mode: campaign.position_order_mode ?? 'alphabetical',
      sales_person: campaign.sales_person ?? '',
      departure_address: campaign.departure_address ?? '',
      notes: campaign.notes,
      default_allowance: campaign.default_allowance ?? 0,
      position_list: campaign.position_list ?? [],
      setup_onsite_ids: campaign.setup_onsite_ids ?? [],
    });
    setIsCampaignModalOpen(true);
  };

  const openCloneCampaignModal = (
    campaign: RosterSchedule,
    positions: string[],
  ) => {
    setCampaignFormError('');
    setCampaignModalMode('clone');
    setCloneSourceCampaign(campaign);
    setCopyAssignmentsOnClone(true);
    setCampaignForm({
      id: null,
      schedule_type:
        campaign.schedule_type as OnsiteScheduleInput['schedule_type'],
      branch_code: campaign.branch_code,
      schedule_date: selectedDate,
      campaign_code: buildNextCampaignCode(selectedDate),
      company_name: campaign.company_name,
      contact_person: campaign.contact_person,
      company_address: campaign.company_address,
      position_order_mode: campaign.position_order_mode ?? 'alphabetical',
      sales_person: campaign.sales_person ?? '',
      departure_address: campaign.departure_address ?? '',
      notes: campaign.notes,
      default_allowance: campaign.default_allowance ?? 0,
      setup_onsite_ids: campaign.setup_onsite_ids ?? [],
      position_list:
        positions.length > 0
          ? [...positions]
          : [
              ...campaignTemplates[
                campaign.schedule_type as OnsiteScheduleInput['schedule_type']
              ],
            ],
    });
    setIsCampaignModalOpen(true);
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setCampaignFormError('');
    if (
      !campaignForm.campaign_code.trim() ||
      !campaignForm.company_name.trim()
    ) {
      setCampaignFormError('Vui lòng nhập Mã đoàn khám và Tên công ty.');
      return;
    }

    try {
      if (
        campaignForm.schedule_type === 'setup' &&
        !campaignForm.setup_onsite_ids?.length
      ) {
        const legacySetup =
          campaignModalMode === 'edit' &&
          selectedCampaign?.schedule_type === 'setup' &&
          !selectedCampaign.setup_onsite_ids?.length;
        if (!legacySetup)
          throw new Error(
            'Vui lòng chọn đoàn Onsite HC và ít nhất một ngày khám liên quan.',
          );
      }
      if (campaignModalMode === 'clone' && cloneSourceCampaign) {
        const sourceAssigns = assignments.filter(
          (a) => a.schedule_id === cloneSourceCampaign.id,
        );
        const { schedule: cloned, skippedNames } = await cloneCampaign(
          campaignForm,
          sourceAssigns,
          copyAssignmentsOnClone,
        );
        openCampaign(cloned);
        setIsCampaignModalOpen(false);
        onCloned(cloned, skippedNames);
        showNotice(
          `Đã nhân bản đoàn khám "${cloned.company_name}" (${cloned.campaign_code}).`,
        );
        return;
      }

      const payload: OnsiteScheduleInput = {
        ...campaignForm,
        position_list:
          campaignModalMode === 'create'
            ? validatePositionList(campaignForm.position_list ?? [])
            : campaignForm.position_list,
      };

      if (campaignModalMode === 'create') {
        const inputs = buildMultiDayCampaigns(payload, campaignDates);
        const withSetup =
          createSetupTogether && payload.schedule_type === 'onsite_exam';
        const setupInputs = withSetup
          ? buildMultiDayCampaigns(
              {
                ...payload,
                schedule_type: 'setup',
                campaign_code: `${payload.campaign_code}-SETUP`,
                position_list: validatePositionList(setupPositions),
                default_allowance: 0,
              },
              setupDates,
            )
          : undefined;
        const created = withSetup
          ? await createCampaigns(inputs, setupInputs)
          : inputs.length === 1
            ? [await upsertCampaign(inputs[0])]
            : await createCampaigns(inputs);
        const first = [...created]
          .filter((item) => !withSetup || item.schedule_type === 'onsite_exam')
          .sort((a, b) => a.schedule_date.localeCompare(b.schedule_date))[0];
        openCampaign(first);
        setIsCampaignModalOpen(false);
        onCreated();
        showNotice(
          withSetup
            ? `Đã tạo ${inputs.length} lịch HC và ${setupInputs!.length} lịch set-up cho "${payload.company_name}".`
            : `Đã tạo ${created.length} lịch cho đoàn "${payload.company_name}".`,
        );
        return;
      }

      const saved = await upsertCampaign(payload);
      openCampaign(saved);
      setIsCampaignModalOpen(false);
      showNotice(
        campaignForm.id
          ? `Đã cập nhật thông tin đoàn "${saved.company_name}".`
          : `Đã tạo đoàn khám "${saved.company_name}" (${saved.campaign_code}).`,
      );
    } catch (err) {
      setCampaignFormError(
        err instanceof Error ? err.message : 'Không thể lưu đoàn khám.',
      );
    }
  };

  /** A template saved while creating replaces the old one but keeps positions added by hand. */
  const applySavedTemplate = (type: CampaignType, positions: string[]) => {
    if (
      !isCampaignModalOpen ||
      campaignModalMode !== 'create' ||
      !startFromTemplate ||
      campaignForm.schedule_type !== type
    )
      return;
    const extra = (campaignForm.position_list ?? []).filter(
      (position) => !campaignTemplates[type].includes(position),
    );
    setCampaignForm((previous) => ({
      ...previous,
      position_list: [...new Set([...positions, ...extra])],
    }));
  };

  return {
    isCampaignModalOpen,
    setIsCampaignModalOpen,
    campaignModalMode,
    cloneSourceCampaign,
    startFromTemplate,
    setStartFromTemplate,
    copyAssignmentsOnClone,
    setCopyAssignmentsOnClone,
    campaignForm,
    setCampaignForm,
    campaignDates,
    setCampaignDates,
    campaignFormError,
    createSetupTogether,
    setCreateSetupTogether,
    setupDates,
    setSetupDates,
    setupPositions,
    setSetupPositions,
    openCreateCampaignModal,
    openEditCampaignModal,
    openCloneCampaignModal,
    handleSaveCampaign,
    applySavedTemplate,
  };
}

export type CampaignFormState = ReturnType<typeof useCampaignForm>;
