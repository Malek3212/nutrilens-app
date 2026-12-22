import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { confirmDelete, validEmail } from './access';
import { api, ApiError } from './api';
import { useAppStore } from './session';
import { useCopy } from './strings';
import type { User } from './types';
import { Action, color, Copy, Field, Heading, Loading, Message, Panel, styles, useErrorText } from './ui';
import { useLoad } from './useLoad';

type StatusFilter = 'all' | 'active' | 'suspended';

type AccountStats = {
  total: number;
  active: number;
  suspended: number;
};

type AccountFormValues = {
  name: string;
  email: string;
  password: string;
};

type AccountFieldErrors = Partial<Record<keyof AccountFormValues, string>>;

function summarizeAccounts(users: readonly User[]): AccountStats {
  let active = 0;
  let suspended = 0;
  for (const user of users) {
    if (user.suspended) suspended += 1;
    else active += 1;
  }
  return { total: users.length, active, suspended };
}

function filterAccounts(users: readonly User[], query: string, status: StatusFilter): User[] {
  const normalized = query.trim().toLowerCase();
  return users.filter((user) => {
    if (status === 'active' && user.suspended) return false;
    if (status === 'suspended' && !user.suspended) return false;
    if (!normalized) return true;
    return user.name.toLowerCase().includes(normalized) || user.email.toLowerCase().includes(normalized);
  });
}

function formatAdminError(cause: unknown, rtl: boolean, fallback: (value: unknown) => string): string {
  if (cause instanceof ApiError) {
    if (cause.status === 409) {
      return rtl ? 'هذا البريد الإلكتروني مسجّل لحساب آخر.' : 'This email address is already registered.';
    }
    if (cause.status === 404) {
      return rtl ? 'لم يعد هذا الحساب موجودًا. تم تحديث القائمة.' : 'This account no longer exists. The list has been refreshed.';
    }
    if (cause.status === 403) {
      return rtl ? 'تتطلب هذه العملية صلاحيات المسؤول.' : 'Administrator permission is required for this action.';
    }
    if (cause.status === 429) {
      return rtl ? 'عدد الطلبات مرتفع جدًا. انتظر قليلًا وحاول مرة أخرى.' : 'Too many requests. Wait a moment and try again.';
    }
    if (cause.status >= 500) {
      return rtl ? 'حدث خطأ في الخادم. حاول مرة أخرى بعد قليل.' : 'The server could not complete this request. Please try again.';
    }
    return cause.message;
  }
  return fallback(cause);
}

function validateAccountForm(
  form: AccountFormValues,
  isEdit: boolean,
  rtl: boolean,
): { values?: { name: string; email: string; password: string }; errors: AccountFieldErrors } {
  const name = form.name.trim();
  const email = form.email.trim().toLowerCase();
  const errors: AccountFieldErrors = {};

  if (!name) {
    errors.name = rtl ? 'الاسم مطلوب.' : 'Name is required.';
  }
  if (!validEmail(email)) {
    errors.email = rtl ? 'أدخل بريدًا إلكترونيًا صحيحًا.' : 'Enter a valid email address.';
  }
  if (!isEdit && form.password.length < 8) {
    errors.password = rtl
      ? 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.'
      : 'Password must be at least 8 characters.';
  }

  if (Object.keys(errors).length > 0) return { errors };
  return { values: { name, email, password: form.password }, errors };
}

export function AdminScreen() {
  const { t, rtl } = useCopy();
  const errorText = useErrorText();
  const self = useAppStore((state) => state.session?.user.id);
  const { data, error: loadError, pending, retry } = useLoad(api.users);
  const [editing, setEditing] = useState<User | null | undefined>();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [busyUserId, setBusyUserId] = useState<string>();
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const stats = useMemo(() => summarizeAccounts(data ?? []), [data]);
  const visibleUsers = useMemo(
    () => filterAccounts(data ?? [], query, statusFilter),
    [data, query, statusFilter],
  );
  const isFiltering = query.trim().length > 0 || statusFilter !== 'all';

  async function runUserAction(userId: string, work: () => Promise<unknown>, successMessage: string) {
    setBusyUserId(userId);
    setError('');
    setFeedback('');
    try {
      await work();
      setFeedback(successMessage);
      retry();
    } catch (cause) {
      setError(formatAdminError(cause, rtl, errorText));
      if (cause instanceof ApiError && cause.status === 404) {
        retry();
      }
    } finally {
      setBusyUserId(undefined);
    }
  }

  function handleFormSaved(isEdit: boolean) {
    setEditing(undefined);
    setError('');
    setFeedback(
      isEdit
        ? (rtl ? 'تم تحديث بيانات الحساب بنجاح.' : 'Account details updated successfully.')
        : (rtl ? 'تم إنشاء الحساب بنجاح.' : 'Account created successfully.'),
    );
    retry();
  }

  if (editing !== undefined) {
    return (
      <AccountForm
        original={editing}
        onCancel={() => setEditing(undefined)}
        onSaved={() => handleFormSaved(editing !== null)}
        onStaleAccount={() => {
          setEditing(undefined);
          setError(rtl ? 'لم يعد هذا الحساب موجودًا. تم تحديث القائمة.' : 'This account no longer exists. The list has been refreshed.');
          retry();
        }}
      />
    );
  }

  return (
    <>
      <View style={adminStyle.header}>
        <Heading large>{t('manageAccounts')}</Heading>
        <Action
          label={t('createUser')}
          disabled={Boolean(busyUserId)}
          onPress={() => {
            setError('');
            setFeedback('');
            setEditing(null);
          }}
        />
      </View>

      {!loadError && data && <AccountStatsRow stats={stats} rtl={rtl} />}

      {!loadError && data && data.length > 0 && (
        <AccountFilterBar
          query={query}
          status={statusFilter}
          onQueryChange={setQuery}
          onStatusChange={setStatusFilter}
          onClear={() => {
            setQuery('');
            setStatusFilter('all');
          }}
        />
      )}

      {feedback ? (
        <StatusBanner text={feedback} variant="success" onDismiss={() => setFeedback('')} />
      ) : null}

      {error ? (
        <StatusBanner text={error} variant="danger" onDismiss={() => setError('')} />
      ) : null}

      {pending && <Loading />}

      {Boolean(loadError) && (
        <Panel>
          <StatusBanner text={formatAdminError(loadError, rtl, errorText)} variant="danger" />
          <Action label={t('retry')} onPress={retry} />
        </Panel>
      )}

      {!loadError && !pending && visibleUsers.length === 0 && (
        <EmptyAccountsCard isFiltering={isFiltering} onClear={() => { setQuery(''); setStatusFilter('all'); }} />
      )}

      {!loadError && !pending && visibleUsers.map((user) => (
        <AccountCard
          key={user.id}
          user={user}
          protectedAccount={user.id === self || user.role === 'ADMIN'}
          disabled={Boolean(busyUserId)}
          busy={busyUserId === user.id}
          onEdit={() => {
            setError('');
            setFeedback('');
            setEditing(user);
          }}
          onToggleStatus={() => void runUserAction(
            user.id,
            () => api.changeUserStatus(user.id, !user.suspended),
            user.suspended
              ? (rtl ? 'تمت إعادة تفعيل الحساب.' : 'Account reactivated.')
              : (rtl ? 'تم إيقاف الحساب.' : 'Account suspended.'),
          )}
          onDelete={() => confirmDelete(
            t('confirmAccountDelete'),
            t('cancel'),
            t('remove'),
            () => void runUserAction(
              user.id,
              () => api.deleteUser(user.id),
              rtl ? 'تم حذف الحساب وبياناته.' : 'Account and related data deleted.',
            ),
          )}
        />
      ))}
    </>
  );
}

function AccountStatsRow({ stats, rtl }: { stats: AccountStats; rtl: boolean }) {
  const { t } = useCopy();
  const items = [
    { label: rtl ? 'الإجمالي' : 'Total', value: stats.total, tint: color.text },
    { label: t('active'), value: stats.active, tint: color.lime },
    { label: t('suspended'), value: stats.suspended, tint: color.amber },
  ];
  return (
    <View style={[adminStyle.statsRow, rtl && styles.reverse]}>
      {items.map((item) => (
        <View key={item.label} style={adminStyle.statCard}>
          <Copy style={adminStyle.statLabel}>{item.label}</Copy>
          <Copy style={[adminStyle.statValue, { color: item.tint }]}>{item.value}</Copy>
        </View>
      ))}
    </View>
  );
}

function AccountFilterBar({
  query,
  status,
  onQueryChange,
  onStatusChange,
  onClear,
}: {
  query: string;
  status: StatusFilter;
  onQueryChange(value: string): void;
  onStatusChange(value: StatusFilter): void;
  onClear(): void;
}) {
  const { t, rtl } = useCopy();
  const filters: { value: StatusFilter; label: string }[] = [
    { value: 'all', label: rtl ? 'الكل' : 'All' },
    { value: 'active', label: t('active') },
    { value: 'suspended', label: t('suspended') },
  ];
  const hasFilter = query.trim().length > 0 || status !== 'all';

  return (
    <Panel>
      <Field
        label={rtl ? 'البحث عن حساب' : 'Search accounts'}
        placeholder={rtl ? 'ابحث بالاسم أو البريد الإلكتروني' : 'Search by name or email'}
        value={query}
        autoCapitalize="none"
        onChangeText={onQueryChange}
      />
      <View style={[styles.row, rtl && styles.reverse]}>
        {filters.map((option) => {
          const active = status === option.value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onStatusChange(option.value)}
              style={[adminStyle.filterChip, active && adminStyle.filterChipActive]}
            >
              <Copy style={[adminStyle.filterText, active && adminStyle.filterTextActive]}>
                {option.label}
              </Copy>
            </Pressable>
          );
        })}
        {hasFilter && (
          <Pressable accessibilityRole="button" onPress={onClear} style={adminStyle.clearChip}>
            <Copy style={adminStyle.clearText}>{rtl ? 'مسح' : 'Clear'}</Copy>
          </Pressable>
        )}
      </View>
    </Panel>
  );
}

function StatusBanner({
  text,
  variant,
  onDismiss,
}: {
  text: string;
  variant: 'danger' | 'success';
  onDismiss?(): void;
}) {
  const { rtl } = useCopy();
  const isDanger = variant === 'danger';
  return (
    <View
      style={[
        adminStyle.banner,
        isDanger ? adminStyle.bannerDanger : adminStyle.bannerSuccess,
        rtl && styles.reverse,
      ]}
    >
      <View style={adminStyle.flexText}>
        <Message text={text} danger={isDanger} />
      </View>
      {onDismiss && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={rtl ? 'إغلاق الرسالة' : 'Dismiss message'}
          onPress={onDismiss}
          style={adminStyle.dismissBtn}
        >
          <Copy style={isDanger ? adminStyle.dangerText : adminStyle.successText}>✕</Copy>
        </Pressable>
      )}
    </View>
  );
}

function EmptyAccountsCard({ isFiltering, onClear }: { isFiltering: boolean; onClear(): void }) {
  const { t, rtl } = useCopy();
  return (
    <Panel>
      <Message
        text={
          isFiltering
            ? (rtl ? 'لا توجد حسابات مطابقة لمعايير البحث الحالية.' : 'No accounts match the current search or filter.')
            : t('noAccounts')
        }
      />
      {isFiltering && (
        <Action label={rtl ? 'إعادة ضبط البحث' : 'Reset filters'} variant="secondary" onPress={onClear} />
      )}
    </Panel>
  );
}

function AccountCard({
  user,
  protectedAccount,
  disabled,
  busy,
  onEdit,
  onToggleStatus,
  onDelete,
}: {
  user: User;
  protectedAccount: boolean;
  disabled: boolean;
  busy: boolean;
  onEdit(): void;
  onToggleStatus(): void;
  onDelete(): void;
}) {
  const { t, rtl } = useCopy();
  return (
    <Panel>
      <View style={[adminStyle.cardTop, rtl && styles.reverse]}>
        <View style={adminStyle.flexText}>
          <Heading>{user.name}</Heading>
          <Copy style={adminStyle.emailText}>{user.email}</Copy>
        </View>
        <View style={[adminStyle.badgeGroup, rtl && styles.reverse]}>
          {user.role === 'ADMIN' && (
            <View style={[adminStyle.badge, adminStyle.adminBadge]}>
              <Copy style={[adminStyle.badgeText, adminStyle.adminBadgeText]}>{t('admin')}</Copy>
            </View>
          )}
          <View style={[adminStyle.badge, user.suspended ? adminStyle.suspendedBadge : adminStyle.activeBadge]}>
            <Copy style={[adminStyle.badgeText, user.suspended ? adminStyle.suspendedText : adminStyle.activeText]}>
              {t(user.suspended ? 'suspended' : 'active')}
            </Copy>
          </View>
        </View>
      </View>

      {protectedAccount ? (
        <Copy style={styles.muted}>
          {rtl ? 'حساب محمي لا يمكن تعديله أو حذفه من هنا.' : 'Protected account cannot be modified or deleted here.'}
        </Copy>
      ) : (
        <View style={[styles.row, rtl && styles.reverse]}>
          <Action label={t('edit')} variant="secondary" disabled={disabled} onPress={onEdit} />
          <Action
            label={busy ? t('loading') : t(user.suspended ? 'reactivate' : 'suspend')}
            variant="secondary"
            disabled={disabled}
            onPress={onToggleStatus}
          />
          <Action
            label={t('remove')}
            variant="danger"
            disabled={disabled}
            onPress={onDelete}
          />
        </View>
      )}
    </Panel>
  );
}

function AccountForm({
  original,
  onSaved,
  onCancel,
  onStaleAccount,
}: {
  original: User | null;
  onSaved(): void;
  onCancel(): void;
  onStaleAccount(): void;
}) {
  const { t, rtl } = useCopy();
  const errorText = useErrorText();
  const [form, setForm] = useState<AccountFormValues>({
    name: original?.name ?? '',
    email: original?.email ?? '',
    password: '',
  });
  const [fieldErrors, setFieldErrors] = useState<AccountFieldErrors>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  function updateField<K extends keyof AccountFormValues>(key: K, value: AccountFormValues[K]) {
    setForm((old) => ({ ...old, [key]: value }));
    if (fieldErrors[key]) setFieldErrors((old) => ({ ...old, [key]: undefined }));
    if (error) setError('');
  }

  async function save() {
    const result = validateAccountForm(form, original !== null, rtl);
    if (!result.values) {
      setFieldErrors(result.errors);
      setError(t(original ? 'invalidEditAccount' : 'invalidNewAccount'));
      return;
    }

    setPending(true);
    setError('');
    setFieldErrors({});
    try {
      if (original) {
        await api.updateUser(original.id, { name: result.values.name, email: result.values.email });
      } else {
        await api.createUser(result.values);
      }
      onSaved();
    } catch (cause) {
      if (original && cause instanceof ApiError && cause.status === 404) {
        onStaleAccount();
        return;
      }
      setError(formatAdminError(cause, rtl, errorText));
    } finally {
      setPending(false);
    }
  }

  return (
    <Panel>
      <Heading large>{t(original ? 'editUser' : 'createUser')}</Heading>

      <View style={adminStyle.fieldBlock}>
        <Field
          label={t('name')}
          value={form.name}
          maxLength={80}
          onChangeText={(value) => updateField('name', value)}
        />
        {fieldErrors.name ? <Copy style={adminStyle.fieldError}>{fieldErrors.name}</Copy> : null}
      </View>

      <View style={adminStyle.fieldBlock}>
        <Field
          label={t('email')}
          value={form.email}
          maxLength={120}
          autoCapitalize="none"
          keyboardType="email-address"
          onChangeText={(value) => updateField('email', value)}
        />
        {fieldErrors.email ? <Copy style={adminStyle.fieldError}>{fieldErrors.email}</Copy> : null}
      </View>

      {!original && (
        <View style={adminStyle.fieldBlock}>
          <Field
            label={t('password')}
            value={form.password}
            maxLength={128}
            secureTextEntry
            autoComplete="new-password"
            onChangeText={(value) => updateField('password', value)}
          />
          {fieldErrors.password ? <Copy style={adminStyle.fieldError}>{fieldErrors.password}</Copy> : null}
        </View>
      )}

      {error ? <StatusBanner text={error} variant="danger" onDismiss={() => setError('')} /> : null}

      <View style={adminStyle.formActions}>
        <Action label={t(pending ? 'loading' : 'accountSave')} disabled={pending} onPress={() => void save()} />
        <Action label={t('cancel')} variant="secondary" disabled={pending} onPress={onCancel} />
      </View>
    </Panel>
  );
}

const adminStyle = StyleSheet.create({
  header: { gap: 12 },
  flexText: { flex: 1, minWidth: 0, gap: 2 },
  statsRow: { flexDirection: 'row', gap: 8 },
  statCard: {
    flex: 1,
    backgroundColor: color.elevated,
    borderColor: color.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    gap: 2,
  },
  statLabel: { color: color.muted, fontSize: 12, fontWeight: '600' },
  statValue: { fontSize: 22, fontWeight: '700', lineHeight: 28 },
  filterChip: {
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.canvas,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  filterChipActive: { backgroundColor: color.lime, borderColor: color.lime },
  filterText: { color: color.muted, fontSize: 13, fontWeight: '600' },
  filterTextActive: { color: color.limeInk },
  clearChip: { paddingHorizontal: 10, paddingVertical: 7 },
  clearText: { color: color.teal, fontSize: 13, fontWeight: '600' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: color.elevated,
  },
  bannerDanger: { borderColor: color.danger },
  bannerSuccess: { borderColor: color.lime },
  dismissBtn: { paddingHorizontal: 4, paddingVertical: 2 },
  dangerText: { color: color.danger, fontWeight: '700', fontSize: 14 },
  successText: { color: color.lime, fontWeight: '700', fontSize: 14 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  emailText: { color: color.muted, fontSize: 14 },
  badgeGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1 },
  badgeText: { fontSize: 12, fontWeight: '700', lineHeight: 16 },
  activeBadge: { borderColor: color.lime, backgroundColor: color.elevated },
  activeText: { color: color.lime },
  suspendedBadge: { borderColor: color.amber, backgroundColor: color.elevated },
  suspendedText: { color: color.amber },
  adminBadge: { borderColor: color.periwinkle, backgroundColor: color.elevated },
  adminBadgeText: { color: color.periwinkle },
  fieldBlock: { gap: 4 },
  fieldError: { color: color.danger, fontSize: 12, lineHeight: 16 },
  formActions: { gap: 8 },
});
