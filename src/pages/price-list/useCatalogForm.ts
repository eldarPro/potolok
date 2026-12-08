import { useEffect, useState } from 'react';
import { useIonRouter } from '@ionic/react';
import { useParams } from 'react-router-dom';
import { uuid } from '../../lib/uuid';
import { useT } from '../../lib/i18n';

interface CatalogEntry { id: string; title: string }

interface FormOptions<T extends CatalogEntry> {
  load: () => T[];
  save: (item: T) => void;
  empty: () => Omit<T, 'id'>;
  /** Form state for a stored item; by default the item over the empty form */
  fromStored?: (stored: Omit<T, 'id'>) => Omit<T, 'id'>;
}

// New/edit form for a price-list item: reads `:id` from the route, saves and goes back
export function useCatalogForm<T extends CatalogEntry>({ load, save, empty, fromStored }: FormOptions<T>) {
  type FormState = Omit<T, 'id'>;
  const { t } = useT();
  const { id } = useParams<{ id?: string }>();
  const router = useIonRouter();
  const [form, setForm] = useState<FormState>(empty);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    const found = load().find(i => i.id === id);
    if (!found) return;
    const stored: Partial<T> = { ...found };
    delete stored.id;
    setForm(fromStored ? fromStored(stored as Omit<T, 'id'>) : { ...empty(), ...stored });
    // load/empty/fromStored are fixed per form; only the route id matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const set = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if (field === 'title') setError('');
  };

  const submit = () => {
    const title = form.title.trim();
    if (!title) { setError(t('cf.errorTitle')); return; }
    save({ ...form, id: id ?? uuid(), title } as T);
    router.goBack();
  };

  return { form, set, setForm, isNew: !id, error, submit };
}
