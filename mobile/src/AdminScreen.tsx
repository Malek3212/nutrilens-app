import { useState } from 'react';
import { View } from 'react-native';
import { confirmDelete, validEmail } from './access';
import { api } from './api';
import { useAppStore } from './session';
import { useCopy } from './strings';
import type { User } from './types';
import { Action, Copy, Field, Heading, Loading, Message, Panel, styles, useErrorText } from './ui';
import { useLoad } from './useLoad';

export function AdminScreen() {
  const { t, rtl } = useCopy();
  const errorText = useErrorText();
  const self = useAppStore((state) => state.session?.user.id);
  const { data, error: loadError, pending, retry } = useLoad(api.users);
  const [editing, setEditing] = useState<User | null | undefined>();
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState('');

  async function mutate(work: () => Promise<unknown>) {
    setMutating(true);
    setError('');
    try {
      await work();
      retry();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setMutating(false);
    }
  }

  if (editing !== undefined) {
    return <AccountForm original={editing} onCancel={() => setEditing(undefined)}
      onSaved={() => { setEditing(undefined); retry(); }} />;
  }

  return (
    <>
      <Heading large>{t('manageAccounts')}</Heading>
      <Action label={t('createUser')} disabled={mutating} onPress={() => setEditing(null)} />
      <Message text={error} danger />
      {pending && <Loading />}
      {Boolean(loadError) && <Panel><Message text={errorText(loadError)} danger /><Action label={t('retry')} onPress={retry} /></Panel>}
      {data?.length === 0 && !pending && <Panel><Message text={t('noAccounts')} /></Panel>}
      {data?.map((user) => {
        const protectedAccount = user.id === self || user.role === 'ADMIN';
        return (
          <Panel key={user.id}>
            <Heading>{user.name}</Heading>
            <Copy>{user.email}</Copy>
            <Copy style={styles.muted}>
              {user.role === 'ADMIN' ? `${t('admin')} · ` : ''}{t(user.suspended ? 'suspended' : 'active')}
            </Copy>
            <View style={[styles.row, rtl && styles.reverse]}>
              {!protectedAccount && (
                <>
                  <Action label={t('edit')} variant="secondary" disabled={mutating} onPress={() => setEditing(user)} />
                  <Action label={t(user.suspended ? 'reactivate' : 'suspend')} variant="secondary" disabled={mutating}
                    onPress={() => void mutate(() => api.changeUserStatus(user.id, !user.suspended))} />
                  <Action label={t('remove')} variant="danger" disabled={mutating}
                    onPress={() => confirmDelete(t('confirmAccountDelete'), t('cancel'), t('remove'),
                      () => void mutate(() => api.deleteUser(user.id)))} />
                </>
              )}
            </View>
          </Panel>
        );
      })}
    </>
  );
}

function AccountForm({ original, onSaved, onCancel }: { original: User | null; onSaved(): void; onCancel(): void }) {
  const { t } = useCopy();
  const errorText = useErrorText();
  const [form, setForm] = useState({
    name: original?.name ?? '', email: original?.email ?? '', password: '',
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const name = form.name.trim();
    const email = form.email.trim();
    if (!name || !validEmail(email) || (!original && form.password.length < 8)) {
      setError(t(original ? 'invalidEditAccount' : 'invalidNewAccount'));
      return;
    }
    setPending(true);
    setError('');
    try {
      if (original) await api.updateUser(original.id, { name, email });
      else await api.createUser({ name, email, password: form.password });
      onSaved();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <Panel>
      <Heading large>{t(original ? 'editUser' : 'createUser')}</Heading>
      <Field label={t('name')} value={form.name} maxLength={80} onChangeText={(name) => setForm((old) => ({ ...old, name }))} />
      <Field label={t('email')} value={form.email} maxLength={120} autoCapitalize="none" keyboardType="email-address"
        onChangeText={(email) => setForm((old) => ({ ...old, email }))} />
      {!original && <Field label={t('password')} value={form.password} maxLength={128} secureTextEntry autoComplete="new-password"
        onChangeText={(password) => setForm((old) => ({ ...old, password }))} />}
      <Message text={error} danger />
      <Action label={t(pending ? 'loading' : 'accountSave')} disabled={pending} onPress={() => void save()} />
      <Action label={t('cancel')} variant="secondary" disabled={pending} onPress={onCancel} />
    </Panel>
  );
}
