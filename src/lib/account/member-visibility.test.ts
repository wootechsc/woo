import { describe, expect, it } from 'vitest';
import {
  filterVisibleAccountMemberRows,
  isVisibleAccountMember,
  type MemberVisibilityOptions,
} from './member-visibility';

describe('member-visibility', () => {
  const megaAdminId = 'user-mega-admin';
  const resellerOwnerId = 'user-reseller-owner';
  const resellerStaffId = 'user-reseller-staff';
  const clientOwnerId = 'user-client-owner';
  const clientAgentId = 'user-client-agent';

  it('hides mega_admin from a direct end-client account', () => {
    const rows = [
      { user_id: megaAdminId, email: 'megaadmin@wootech.com.br', account_role: 'owner' },
      { user_id: clientOwnerId, email: 'argolopaulo5@gmail.com', account_role: 'owner' },
      { user_id: clientAgentId, email: 'equipe@cliente.com', account_role: 'agent' },
    ];

    const options: MemberVisibilityOptions = {
      accountOwnerUserId: clientOwnerId,
      accountResellerId: null,
      megaAdminUserIds: new Set([megaAdminId]),
      resellerSuperAdminUserIds: new Set(),
      callerIsMegaAdmin: false,
    };

    const visible = filterVisibleAccountMemberRows(rows, options);
    expect(visible.map((r) => r.user_id)).toEqual([clientOwnerId, clientAgentId]);
  });

  it('hides mega_admin from a reseller own workspace while keeping the reseller owner and their team', () => {
    const rows = [
      { user_id: megaAdminId, email: 'megaadmin@wootech.com.br', account_role: 'owner' },
      { user_id: resellerOwnerId, email: 'revenda@parceiro.com', account_role: 'owner' },
      { user_id: resellerStaffId, email: 'suporte@parceiro.com', account_role: 'admin' },
    ];

    const options: MemberVisibilityOptions = {
      accountOwnerUserId: resellerOwnerId,
      accountResellerId: null,
      megaAdminUserIds: new Set([megaAdminId]),
      resellerSuperAdminUserIds: new Set([resellerOwnerId]),
      callerIsMegaAdmin: false,
    };

    const visible = filterVisibleAccountMemberRows(rows, options);
    expect(visible.map((r) => r.user_id)).toEqual([resellerOwnerId, resellerStaffId]);
  });

  it('hides both mega_admin and impersonating reseller super_admin from an end-client account under a reseller', () => {
    const rows = [
      { user_id: megaAdminId, email: 'megaadmin@wootech.com.br', account_role: 'owner' },
      { user_id: resellerOwnerId, email: 'revenda@parceiro.com', account_role: 'owner' },
      { user_id: clientOwnerId, email: 'cliente@empresa.com', account_role: 'admin' },
      { user_id: clientAgentId, email: 'atendente@empresa.com', account_role: 'agent' },
    ];

    const options: MemberVisibilityOptions = {
      accountOwnerUserId: null,
      accountResellerId: 'reseller-1',
      megaAdminUserIds: new Set([megaAdminId]),
      resellerSuperAdminUserIds: new Set([resellerOwnerId]),
      callerIsMegaAdmin: false,
    };

    const visible = filterVisibleAccountMemberRows(rows, options);
    expect(visible.map((r) => r.user_id)).toEqual([clientOwnerId, clientAgentId]);
  });

  it('hides mega_admin even when mega_admin is the caller impersonating a client account', () => {
    const options: MemberVisibilityOptions = {
      accountOwnerUserId: clientOwnerId,
      accountResellerId: null,
      megaAdminUserIds: new Set([megaAdminId]),
      resellerSuperAdminUserIds: new Set(),
      callerIsMegaAdmin: true,
    };

    expect(isVisibleAccountMember(megaAdminId, options)).toBe(false);
    expect(isVisibleAccountMember(clientOwnerId, options)).toBe(true);
  });

  it('keeps mega_admin when viewing their own platform workspace as mega_admin', () => {
    const options: MemberVisibilityOptions = {
      accountOwnerUserId: megaAdminId,
      accountResellerId: null,
      megaAdminUserIds: new Set([megaAdminId]),
      resellerSuperAdminUserIds: new Set(),
      callerIsMegaAdmin: true,
    };

    expect(isVisibleAccountMember(megaAdminId, options)).toBe(true);
  });

  it('still hides mega_admin from non-mega-admin callers even if account owner_user_id matches mega_admin', () => {
    const options: MemberVisibilityOptions = {
      accountOwnerUserId: megaAdminId,
      accountResellerId: null,
      megaAdminUserIds: new Set([megaAdminId]),
      resellerSuperAdminUserIds: new Set(),
      callerIsMegaAdmin: false,
    };

    expect(isVisibleAccountMember(megaAdminId, options)).toBe(false);
  });
});
