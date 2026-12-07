// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { errorMessage } from '@/api/http';
import { centsToMoney, expensesApi, type ExpenseCategory, type ExpenseRecurrence, type NewExpense } from '@/api/expensesApi';
import { todayIsoDate } from '@/lib/format';
import { MoneyInput } from '@/pages/catalog/packageRules/MoneyInput';
import { Field } from '@/ui/Field';
import { FilePicker } from '@/ui/FilePicker';
import { Icon } from '@/ui/Icon';
import { Modal } from '@/ui/Modal';
import { SelectMenu } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';

import { RECURRENCE_OPTIONS, splitInstallments } from './expenseLabels';
import { ATTACHMENT_ACCEPT } from './AttachmentsDialog';

type Mode = 'single' | 'installments' | 'fixed';
const MODE_OPTIONS: readonly { readonly id: Mode; readonly label: string; readonly description: string }[] = [
  { id: 'single', label: 'Avulsa (vence uma vez)', description: 'Conserto, compra, boleto único' },
  { id: 'installments', label: 'Parcelada', description: 'Compra dividida em parcelas mensais' },
  { id: 'fixed', label: 'Fixa (repete sozinha)', description: 'Aluguel, internet, energia, salários' },
];
const MAXIMUM_INSTALLMENTS = 60;

type Props = { readonly categories: readonly ExpenseCategory[]; readonly onCategoryCreated: () => void; readonly onClose: () => void; readonly onSaved: () => void };

// Panel > Contas a pagar > Nova conta: the bill goes to the SDK module; the optional file goes to the private bucket right after.
export function NewExpenseDialog({ categories, onCategoryCreated, onClose, onSaved }: Props): ReactNode {
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('single');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');
  const [newCategory, setNewCategory] = useState<string | undefined>(undefined);
  const [extraCategories, setExtraCategories] = useState<ExpenseCategory[]>([]);
  const [amountCents, setAmountCents] = useState(0);
  const [dueDate, setDueDate] = useState(todayIsoDate());
  const [installmentCount, setInstallmentCount] = useState(2);
  const [recurrence, setRecurrence] = useState<ExpenseRecurrence>('monthly');
  const [dueDay, setDueDay] = useState(10);
  const [supplier, setSupplier] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const allCategories = [...categories, ...extraCategories];

  async function handleCreateCategory(): Promise<void> {
    const trimmed = newCategory?.trim() ?? '';
    if (trimmed.length < 2) return;
    try {
      const created = await expensesApi.createCategory(trimmed);
      setExtraCategories((current) => [...current, created]);
      setCategoryId(created.id);
      setNewCategory(undefined);
      onCategoryCreated();
    } catch (caught: unknown) {
      toast.error(errorMessage(caught));
    }
  }

  function buildExpense(): NewExpense | undefined {
    if (name.trim().length < 2) return setError('Dê um nome à conta (ex.: Conta de luz).'), undefined;
    if (categoryId === '') return setError('Escolha a categoria.'), undefined;
    if (amountCents <= 0) return setError('Informe o valor.'), undefined;
    const common = { name: name.trim(), categoryId, ...(supplier.trim() ? { supplier: supplier.trim() } : {}), ...(notes.trim() ? { notes: notes.trim() } : {}) };
    if (mode === 'fixed') return { ...common, kind: 'fixed', expectedAmount: centsToMoney(amountCents), recurrence, ...(recurrence === 'fortnightly' ? {} : { dueDay }) };
    if (dueDate === '') return setError('Informe o vencimento.'), undefined;
    if (mode === 'single') return { ...common, kind: 'variable', expectedAmount: centsToMoney(amountCents), dueDate };
    const installments = splitInstallments({ totalCents: amountCents, count: installmentCount, firstDueDate: dueDate });
    return { ...common, kind: 'variable', expectedAmount: centsToMoney(amountCents), installments: installments.map((part) => ({ amount: centsToMoney(part.amountCents), dueDate: part.dueDate })) };
  }

  async function handleSave(): Promise<void> {
    const expense = buildExpense();
    if (!expense) return;
    setError(undefined);
    setIsSaving(true);
    try {
      const created = await expensesApi.create(expense);
      if (file) await expensesApi.attach(created.expense.id, file).catch((caught: unknown) => toast.error(`Conta salva, mas o anexo falhou: ${errorMessage(caught)}`));
      toast.success(mode === 'fixed' ? 'Conta fixa criada. Os próximos vencimentos já aparecem.' : 'Conta lançada.');
      onSaved();
    } catch (caught: unknown) {
      toast.error(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  const amountLabel = mode === 'fixed' ? 'Valor de cada vencimento' : mode === 'installments' ? 'Valor total' : 'Valor';
  return (
    <Modal title="Nova conta a pagar" onClose={onClose} isWide>
      <div className="form-grid">
        <div className="is-wide">
          <Field label="Tipo">{(props) => <SelectMenu id={props.id} label="Tipo" value={mode} options={MODE_OPTIONS} onChange={(next) => setMode(next as Mode)} />}</Field>
        </div>
        <Field label="Nome" error={error !== undefined && name.trim().length < 2 ? error : undefined}>
          {(props) => <input {...props} maxLength={120} value={name} placeholder="Conta de luz" onChange={(event) => setName(event.target.value)} />}
        </Field>
        <Field label="Fornecedor" hint="Opcional.">{(props) => <input {...props} maxLength={120} value={supplier} placeholder="Companhia de energia" onChange={(event) => setSupplier(event.target.value)} />}</Field>
        <div className="expense-category-field">
          {newCategory === undefined ? (
            <>
              <Field label="Categoria">{(props) => <SelectMenu id={props.id} label="Categoria" value={categoryId} options={allCategories.map((category) => ({ id: category.id, label: category.name }))} onChange={setCategoryId} />}</Field>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => setNewCategory('')}><Icon name="plus" />Nova categoria</button>
            </>
          ) : (
            <>
              <Field label="Nova categoria">{(props) => <input {...props} maxLength={80} autoFocus value={newCategory} placeholder="Manutenção da piscina" onChange={(event) => setNewCategory(event.target.value)} />}</Field>
              <div className="action-row">
                <button type="button" className="btn btn-primary btn-small" disabled={(newCategory.trim().length) < 2} onClick={() => void handleCreateCategory()}>Criar</button>
                <button type="button" className="btn btn-secondary btn-small" onClick={() => setNewCategory(undefined)}>Voltar</button>
              </div>
            </>
          )}
        </div>
        <Field label={amountLabel} error={error !== undefined && amountCents <= 0 ? error : undefined}>
          {(props) => <MoneyInput id={props.id} cents={amountCents} describedBy={props['aria-describedby']} onChange={setAmountCents} />}
        </Field>
        {mode === 'fixed' ? (
          <>
            <Field label="Repete">{(props) => <SelectMenu id={props.id} label="Repete" value={recurrence} options={RECURRENCE_OPTIONS} onChange={(next) => setRecurrence(next as ExpenseRecurrence)} />}</Field>
            {recurrence === 'fortnightly' ? null : (
              <Field label="Dia do vencimento" hint="Mês sem esse dia vence no último dia.">
                {(props) => <input {...props} type="number" min={1} max={31} value={dueDay} onChange={(event) => setDueDay(Math.min(31, Math.max(1, Number(event.target.value) || 1)))} />}
              </Field>
            )}
          </>
        ) : (
          <>
            <Field label={mode === 'installments' ? 'Vencimento da 1ª parcela' : 'Vencimento'}>{(props) => <input {...props} type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />}</Field>
            {mode === 'installments' ? (
              <Field label="Parcelas" hint="Uma por mês, a partir do 1º vencimento.">
                {(props) => <input {...props} type="number" min={2} max={MAXIMUM_INSTALLMENTS} value={installmentCount} onChange={(event) => setInstallmentCount(Math.min(MAXIMUM_INSTALLMENTS, Math.max(2, Number(event.target.value) || 2)))} />}
              </Field>
            ) : null}
          </>
        )}
        <div className="is-wide"><Field label="Observações" hint="Opcional.">{(props) => <textarea {...props} rows={2} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} />}</Field></div>
        <div className="is-wide expense-file-pick">
          <FilePicker label={file ? 'Trocar anexo' : 'Anexar boleto ou nota'} accept={ATTACHMENT_ACCEPT} isDisabled={isSaving} onPick={setFile} />
          <small className="muted">{file ? file.name : 'PDF, foto ou XML, até 10 MB. Fica guardado em local privado.'}</small>
        </div>
      </div>
      {error && name.trim().length >= 2 && amountCents > 0 ? <p className="field-error" role="alert">{error}</p> : null}
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" aria-busy={isSaving} disabled={isSaving} onClick={() => void handleSave()}>{isSaving ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </Modal>
  );
}
