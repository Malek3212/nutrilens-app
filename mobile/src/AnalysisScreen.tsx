import { MealDate, mealDay, mealTimestamp, validDay } from './MealDate';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { parseAmount } from './access';
import { api, ApiError } from './api';
import { NutritionFields, parseEntry, toEntry, type Entry } from './NutritionFields';
import { useCopy } from './strings';
import type { AnalysisInput, AnalysisItem, MealInput } from './types';
import { Action, Copy, Field, Heading, Message, Panel, styles, useErrorText } from './ui';

type DraftItem = Entry & { id: number; grams: string; lastGrams: number };
const maxBase64Length = 7_000_000;
const macroFields = ['calories', 'protein', 'carbs', 'fat'] as const;

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function imageMime(data: string) {
  if (data.startsWith('/9j/')) return 'image/jpeg';
  if (data.startsWith('iVBORw0KGgo')) return 'image/png';
  if (data.startsWith('UklGR') && atob(data.slice(0, 16)).slice(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function makeDraft(items: AnalysisItem[]): DraftItem[] {
  return items.map((item, id) => ({
    ...toEntry(item), id, grams: String(item.grams), lastGrams: item.grams,
  }));
}

function scalePortion(item: DraftItem): DraftItem {
  const grams = parseAmount(item.grams);
  if (!Number.isFinite(grams) || grams <= 0 || grams === item.lastGrams || item.lastGrams <= 0) return item;
  const ratio = grams / item.lastGrams;
  const next = { ...item, lastGrams: grams };
  for (const key of macroFields) {
    const current = parseAmount(item[key]);
    if (Number.isFinite(current)) next[key] = String(round(current * ratio));
  }
  return next;
}

function combine(items: DraftItem[], name: string): MealInput | null {
  if (!items.length) return null;
  const meal: MealInput = { name: name.trim(), calories: 0, protein: 0, carbs: 0, fat: 0 };
  for (const item of items) {
    const grams = parseAmount(item.grams);
    const values = parseEntry(item, true);
    if (!values || !Number.isFinite(grams) || grams <= 0) return null;
    for (const key of macroFields) meal[key] += values[key];
  }
  for (const key of macroFields) meal[key] = round(meal[key]);
  return meal;
}

async function readVoice(uri: string) {
  if (Platform.OS !== 'web') return { data: await new File(uri).base64(), mimeType: 'audio/mp4' };
  const response = await fetch(uri);
  const blob = await response.blob();
  try {
    return await new Promise<{ data: string; mimeType: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => {
        if (typeof reader.result !== 'string') { reject(new Error('Unreadable recording')); return; }
        resolve({ data: reader.result.slice(reader.result.indexOf(',') + 1), mimeType: blob.type.split(';')[0] || 'audio/webm' });
      };
      reader.readAsDataURL(blob);
    });
  } finally {
    if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
  }
}

export function AnalysisScreen({ initialDay, onCancel, onSaved }: {
  initialDay?: string; onCancel(): void; onSaved(day: string): void;
}) {
  const [day, setDay] = useState(() => initialDay || mealDay());
  const { t, language, rtl } = useCopy();
  const errorText = useErrorText();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [text, setText] = useState('');
  const [mealName, setMealName] = useState('');
  const [draft, setDraft] = useState<DraftItem[]>([]);
  const [recording, setRecording] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => { void setAudioModeAsync({ allowsRecording: false }).catch(() => {}); }, []);

  async function analyze(input: AnalysisInput) {
    if ('data' in input && input.data.length > maxBase64Length) {
      setError(t('mediaLarge'));
      return;
    }
    try {
      const { items } = await api.analyze(input);
      if (items.length === 0) { setError(t('noItems')); return; }
      setDraft(makeDraft(items));
      setMealName(items.map((item) => item.name).join(', ').slice(0, 150));
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 503 ? t('aiUnavailable') : errorText(cause));
    }
  }

  async function analyzeDescription() {
    if (!text.trim()) return;
    setPending(true);
    setError('');
    try {
      await analyze({ type: 'text', text: text.trim(), language });
    } finally {
      setPending(false);
    }
  }

  async function choosePhoto(camera: boolean) {
    setPending(true);
    setError('');
    try {
      if (camera && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) { setError(t('photoDenied')); return; }
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'], base64: true, quality: 0.5,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const photo = result.assets[0];
      if (!photo?.base64) { setError(t('mediaError')); return; }
      const mimeType = imageMime(photo.base64);
      if (!mimeType) { setError(t('photoFormat')); return; }
      await analyze({ type: 'image', data: photo.base64, mimeType, language });
    } catch {
      setError(t('mediaError'));
    } finally {
      setPending(false);
    }
  }

  async function toggleRecording() {
    setPending(true);
    setError('');
    try {
      if (!recording) {
        const permission = await AudioModule.requestRecordingPermissionsAsync();
        if (!permission.granted) { setError(t('micDenied')); return; }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        setRecording(true);
        return;
      }
      await recorder.stop();
      const uri = recorder.uri;
      await setAudioModeAsync({ allowsRecording: false });
      if (!uri) { setError(t('mediaError')); return; }
      await analyze({ type: 'audio', ...await readVoice(uri), language });
    } catch {
      setError(t('mediaError'));
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    } finally {
      if (recording) setRecording(false);
      setPending(false);
    }
  }

  const total = combine(draft.map(scalePortion), mealName);

  async function save() {
    if (!validDay(day)) { setError(t('invalidDate')); return; }
    if (!total || !parseEntry(toEntry(total))) { setError(t('invalidEstimate')); return; }
    setPending(true);
    setError('');
    try {
      await api.createMeal({ ...total, loggedAt: mealTimestamp(day) });
      onSaved(day);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setPending(false);
    }
  }

  const setItem = (id: number, item: DraftItem) => setDraft((old) =>
    old.map((current) => current.id === id ? item : current));

  if (draft.length) {
    return (
      <>
        <Heading large>{t('review')}</Heading>
        <Copy style={styles.muted}>{t('estimateLabel')}</Copy>
        <Field label={t('mealName')} value={mealName} maxLength={150} onChangeText={setMealName} />
        {draft.map((item, index) => (
          <Panel key={item.id}>
            <Heading>{t('item')} {index + 1}</Heading>
            <Field label={t('itemName')} value={item.name} maxLength={150}
              onChangeText={(name) => setItem(item.id, { ...item, name })} />
            <Field label={t('portionGrams')} value={item.grams} keyboardType="decimal-pad"
              onChangeText={(grams) => setItem(item.id, { ...item, grams })}
              onEndEditing={(event) => setItem(item.id, scalePortion({ ...item, grams: event.nativeEvent.text }))} />
            <NutritionFields entry={item} onChange={(next) => setItem(item.id, next)} />
            <Action label={t('remove')} variant="danger" disabled={pending}
              onPress={() => setDraft((old) => old.filter((candidate) => candidate.id !== item.id))} />
          </Panel>
        ))}
        <Panel>
          {total && <Heading>{t('total')} · {total.calories} {t('kcal')}</Heading>}
          <Message text={error} danger />
          <Action label={t(pending ? 'loading' : 'saveEstimate')} disabled={pending}
            onPress={() => void save()} />
          <Action label={t('cancel')} variant="secondary" disabled={pending} onPress={onCancel} />
        </Panel>
      </>
    );
  }

  return (
    <Panel>
      <Heading large>{t('aiLog')}</Heading>
      <Field label={t('describe')} multiline maxLength={1500}
        editable={!recording && !pending} value={text} onChangeText={setText} placeholder={t('describePlaceholder')} />
      <Action label={t('analyzeText')} disabled={text.trim().length < 2 || pending || recording} onPress={() => void analyzeDescription()} />
      <View style={[styles.row, rtl && styles.reverse]}>
        {Platform.OS !== 'web' && <Action label={t('photo')} variant="secondary" disabled={pending || recording}
          onPress={() => void choosePhoto(true)} />}
        <Action label={t('upload')} variant="secondary" disabled={pending || recording} onPress={() => void choosePhoto(false)} />
        <Action label={t(recording ? 'stop' : 'record')} variant="secondary" disabled={pending} onPress={() => void toggleRecording()} />
      </View>
      {pending && <Message text={t('loading')} />}
      <Message text={error} danger />
      <Action label={t('cancel')} variant="secondary" disabled={pending || recording} onPress={onCancel} />
    </Panel>
  );
}
