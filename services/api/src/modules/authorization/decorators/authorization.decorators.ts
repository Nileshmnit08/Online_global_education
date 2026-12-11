import { SetMetadata } from '@nestjs/common';

export const REQUIRED_PERMISSIONS_KEY = 'requiredPermissions';
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

export const REQUIRED_POLICY_KEY = 'requiredPolicy';
export type PolicyRuleName =
  | 'SELF_OR_ADMIN'
  | 'INSTITUTION_SCOPED'
  | 'PARENT_LINKED_CHILD'
  | 'TUTOR_ASSIGNED_STUDENT';

export const RequirePolicy = (policy: PolicyRuleName) =>
  SetMetadata(REQUIRED_POLICY_KEY, policy);
