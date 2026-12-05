import { useState } from 'react';
import { View } from 'react-native';
import { parseAmount } from './access';
import { api } from './api';
import { useCopy } from './strings';
import type { Gender, Goal, Profile } from './types';
import { Action, Copy, Field, Heading, Loading, Message, Options, Panel, styles, useErrorText } from './ui';
import { useLoad } from './useLoad';

export function ProfileScreen() {
  const { t } = useCopy();
  const errorText = useErrorText();
  const { data, pending, error, retry } = useLoad(api.profile);
  if (pending && !data) return <Loading />;
  if (!data || error) return <Panel>
    <Message text={errorText(error)} danger /><Action label={t('retry')} onPress={retry} />
  </Panel>;
  return <ProfileForm initial={data} />;
}

function ProfileForm({ initial }: { initial: Profile }) {
  const { t, rtl, language } = useCopy();
  const errorText = useErrorText();
  const [profile, setProfile] = useState(initial);
  const [form, setForm] = useState({
    name: initial.name ?? '',
    age: initial.age == null ? '' : String(initial.age),
    height: initial.height == null ? '' : String(initial.height),
    weight: initial.weight == null ? '' : String(initial.weight),
    gender: initial.gender ?? 'female' as Gender,
    goal: initial.goal ?? 'maintain' as Goal,
  });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; danger?: boolean }>();

  async function save() {
    const input = {
      ...form,
      name: form.name.trim(),
      age: parseAmount(form.age),
      height: parseAmount(form.height),
      weight: parseAmount(form.weight),
    };
    if (!input.name || !Number.isInteger(input.age) || input.age < 12 || input.age > 100
      || !Number.isFinite(input.height) || input.height < 80 || input.height > 250
      || !Number.isFinite(input.weight) || input.weight < 30 || input.weight > 300) {
      setMessage({ text: t('invalidProfile'), danger: true });
      return;
    }
    setPending(true);
    setMessage(undefined);
    try {
      setProfile(await api.saveProfile(input));
      setMessage({ text: t('saved') });
    } catch (cause) {
      setMessage({ text: errorText(cause), danger: true });
    } finally {
      setPending(false);
    }
  }

  const measures = [
    ['bmi', profile.bmi, ''],
    ['bmr', profile.bmr, t('kcal')],
    ['calories', profile.targetCalories, t('kcal')],
    ['protein', profile.targetProtein, t('gramsUnit')],
    ['carbs', profile.targetCarbs, t('gramsUnit')],
    ['fat', profile.targetFat, t('gramsUnit')],
  ] as const;

  return (
    <>
      <Heading large>{t('profile')}</Heading>
      <Panel>
        <Heading>{t('profileDetails')}</Heading>
        <Field label={t('name')} value={form.name} maxLength={80} onChangeText={(name) => setForm((old) => ({ ...old, name }))} />
        {(['age', 'height', 'weight'] as const).map((field) =>
          <Field key={field} label={t(field)} value={form[field]} keyboardType={field === 'age' ? 'number-pad' : 'decimal-pad'}
            onChangeText={(value) => setForm((old) => ({ ...old, [field]: value }))} />)}
        <Copy>{t('gender')}</Copy>
        <Options values={(['female', 'male'] as const).map((value) => ({ value, label: t(value) }))}
          value={form.gender} onChange={(gender) => setForm((old) => ({ ...old, gender }))} />
        <Copy>{t('goal')}</Copy>
        <Options values={(['loss', 'maintain', 'muscle'] as const).map((value) => ({ value, label: t(value) }))}
          value={form.goal} onChange={(goal) => setForm((old) => ({ ...old, goal }))} />
        {message && <Message {...message} />}
        <Action label={t(pending ? 'loading' : 'saveProfile')} disabled={pending} onPress={() => void save()} />
      </Panel>
      <Panel>
        <Heading>{t('goals')}</Heading>
        {measures.map(([label, value, unit]) => (
          <View key={label} style={[styles.row, rtl && styles.reverse, { justifyContent: 'space-between' }]}>
            <Copy style={styles.muted}>{t(label)}</Copy>
            <Copy>{value == null ? '—' : `${value.toLocaleString(language, { maximumFractionDigits: 1 })} ${unit}`}</Copy>
          </View>
        ))}
      </Panel>
    </>
  );
}
