import { Alert, AlertDescription } from '@/components/ui/alert';
import React from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { BRANCH_NAMES } from '../../../config/branches';
import type { BranchCode } from '../../../types/domain';
import type { StaffFormState, StaffRole } from './types';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, PASSWORD_HINT } from '@/lib/passwordPolicy';
import { getDefaultPermissions } from '@/lib/staffPermissions';
import { StaffPermissionMatrix } from './StaffPermissionMatrix';

const BRANCH_CODES = Object.keys(BRANCH_NAMES) as BranchCode[];

export interface StaffFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  form: StaffFormState;
  setForm: React.Dispatch<React.SetStateAction<StaffFormState>>;
  isSaving: boolean;
  formError: string | null;
  onSave: (event: React.FormEvent<HTMLFormElement>) => Promise<void> | void;
  toggleBranch: (branchCode: BranchCode) => void;
}

export const StaffFormModal: React.FC<StaffFormModalProps> = ({
  isOpen,
  onClose,
  form,
  setForm,
  isSaving,
  formError,
  onSave,
  toggleBranch,
}) => {
  if (!isOpen) return null;

  return (
    <div className="dym-staff-dialog-backdrop" role="presentation">
      <section
        className="dym-staff-dialog dym-staff-account-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="staff-form-title"
      >
        <header>
          <h2 id="staff-form-title">
            {form.userId ? 'Chỉnh sửa nhân viên' : 'Thêm nhân viên mới'}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Đóng hộp thoại"
            data-slot="overlay-close"
            disabled={isSaving}
            onClick={onClose}
            className="dym-overlay-close"
          >
            <X aria-hidden="true" />
          </Button>
        </header>

        <form onSubmit={(event) => void onSave(event)}>
          <div className="dym-staff-account-body">
          <label className="dym-staff-history-permission">
            <span>Cho phép sửa lịch cũ</span>
            <Checkbox checked={form.canEditRosterHistory} disabled={isSaving}
              onCheckedChange={(checked) => setForm((current) => ({ ...current, canEditRosterHistory: checked === true }))} />
          </label>
          {formError && (
            <Alert variant="destructive"><AlertDescription>
              {formError}
            </AlertDescription></Alert>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="staff-display-name" className="text-xs font-medium">
              Họ và tên nhân viên
            </Label>
            <Input
              id="staff-display-name"
              disabled={isSaving}
              type="text"
              value={form.displayName}
              maxLength={100}
              required
              autoFocus
              placeholder="VD: Nguyễn Văn A"
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  displayName: event.target.value,
                }))
              }
              className="h-9 bg-background text-sm shadow-sm"
            />
          </div>

          <div className="dym-staff-form-grid">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff-login-name" className="text-xs font-medium">
                Tài khoản đăng nhập
              </Label>
              <Input
                id="staff-login-name"
                disabled={isSaving}
                type="text"
                value={form.loginName}
                maxLength={32}
                required
                autoComplete="username"
                placeholder="VD: letan.q1"
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    loginName: event.target.value,
                  }))
                }
                className="h-9 bg-background text-sm shadow-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff-role-select" className="text-xs font-medium">
                Vai trò
              </Label>
              <Select
                required
                disabled={isSaving}
                value={form.role}
                onValueChange={(value) =>
                  setForm((current) => ({
                    ...current,
                    role: value as StaffRole,
                    permissions: getDefaultPermissions(value),
                  }))
                }
              >
                <SelectTrigger
                  id="staff-role-select"
                  className="h-9 bg-background text-sm shadow-sm"
                >
                  <SelectValue placeholder="Chọn vai trò" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="receptionist">
                      Nhân viên lễ tân
                    </SelectItem>
                    <SelectItem value="operator">
                      Nhân viên vận hành
                    </SelectItem>
                    <SelectItem value="admin">
                      Quản trị viên
                    </SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>

          {!form.userId && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff-password" className="text-xs font-medium">
                Mật khẩu tạm thời
              </Label>
              <Input
                id="staff-password"
                disabled={isSaving}
                type="password"
                value={form.password}
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={MAX_PASSWORD_LENGTH}
                required
                autoComplete="new-password"
                placeholder={PASSWORD_HINT}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    password: event.target.value,
                  }))
                }
                className="h-9 bg-background text-sm shadow-sm"
              />
            </div>
          )}

          <fieldset disabled={isSaving}>
            <legend>Cơ sở phòng khám được cấp quyền</legend>
            <div className="dym-staff-branch-options">
              {BRANCH_CODES.map((branchCode) => (
                <label key={branchCode}>
                  <Checkbox
                    disabled={isSaving}
                    checked={form.branchCodes.includes(branchCode)}
                    onCheckedChange={() => toggleBranch(branchCode)}
                  />
                  <span>
                    <strong>{branchCode.toUpperCase()}</strong>
                    {BRANCH_NAMES[branchCode]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <StaffPermissionMatrix value={form.permissions} disabled={isSaving}
            onChange={(permissions) => setForm((current) => ({ ...current, permissions }))} />
          </div>

          <footer>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSaving}
              onClick={onClose}
              className="h-9 px-4 text-xs font-medium"
            >
              Hủy
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSaving}
              className="h-9 px-4 text-xs font-medium shadow-sm"
            >
              {isSaving
                ? 'Đang lưu…'
                : form.userId
                  ? 'Lưu'
                  : 'Tạo tài khoản'}
            </Button>
          </footer>
        </form>
      </section>
    </div>
  );
};
