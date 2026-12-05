import { useState } from 'react';
import { api } from './api';
import { validEmail } from './access';
import { useAppStore } from './session';
import { useCopy } from './strings';
import { Action, Field, Heading, Message, Panel, useErrorText } from './ui';

export function AuthScreen() {
  const { t } = useCopy();
  const errorText = useErrorText();
  const signIn = useAppStore((state) => state.signIn);
  const [register, setRegister] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function submit() {
    const email = form.email.trim();
    const name = form.name.trim();
    if (!validEmail(email) || !form.password || (register && (!name || form.password.length < 8))) {
      setError(t(register ? 'invalidNewAccount' : 'invalidAccount'));
      return;
    }
    setError('');
    setPending(true);
    try {
      const session = register
        ? await api.register({ email, name, password: form.password })
        : await api.signIn(email, form.password);
      await signIn(session);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <Panel>
      <Heading large>{t(register ? 'register' : 'signIn')}</Heading>
      {register && <Field label={t('name')} value={form.name} maxLength={80} autoComplete="name"
        onChangeText={(name) => setForm((old) => ({ ...old, name }))} />}
      <Field label={t('email')} value={form.email} maxLength={120} keyboardType="email-address" autoComplete="email"
        autoCapitalize="none" autoCorrect={false} onChangeText={(email) => setForm((old) => ({ ...old, email }))} />
      <Field label={t('password')} value={form.password} maxLength={128} secureTextEntry
        autoComplete={register ? 'new-password' : 'current-password'}
        onChangeText={(password) => setForm((old) => ({ ...old, password }))} onSubmitEditing={() => void submit()} />
      <Message text={error} danger />
      <Action label={t(pending ? 'loading' : register ? 'register' : 'signIn')}
        disabled={pending} onPress={() => void submit()} />
      <Action label={t(register ? 'existingAccount' : 'newAccount')} disabled={pending} variant="secondary"
        onPress={() => { setRegister(!register); setError(''); }} />
    </Panel>
  );
}
