import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ExamStudentMarkDto } from 'dtos';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getApiErrorMessage } from '@/lib/api-error.util';
import { validateMarkInput } from '@/utils/exam-mark.util';

type QuickMarksEntryProps = {
  students: ExamStudentMarkDto[];
  maxScore: number;
  disabled: boolean;
  saveMark: (studentId: number, value: string) => Promise<boolean>;
};

export function QuickMarksEntry({
  students,
  maxScore,
  disabled,
  saveMark,
}: QuickMarksEntryProps) {
  const { t } = useTranslation();
  const listId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const markRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [suggestionsOpen, setSuggestionsOpen] = useState(true);
  const [selectedStudent, setSelectedStudent] =
    useState<ExamStudentMarkDto | null>(null);
  const [mark, setMark] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  useEffect(() => {
    if (selectedStudent) markRef.current?.focus();
  }, [selectedStudent]);

  useEffect(() => {
    if (success && !isSaving && !disabled) searchRef.current?.focus();
  }, [success, isSaving, disabled]);

  const matches = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search || selectedStudent) return [];
    return students
      .filter(
        (student) =>
          student.studentName.toLowerCase().includes(search) ||
          String(student.studentId).includes(search),
      )
      .slice(0, 8);
  }, [query, selectedStudent, students]);
  const showSuggestions = suggestionsOpen && matches.length > 0;
  const highlightedIndex = Math.min(activeIndex, matches.length - 1);

  const selectStudent = (student: ExamStudentMarkDto) => {
    setSelectedStudent(student);
    setQuery(`${student.studentName} · ${student.studentId}`);
    setSuggestionsOpen(false);
    setMark('');
    setError(null);
    setSuccess(null);
  };

  const save = async () => {
    if (!selectedStudent || isSaving || disabled) return;
    const validationError =
      mark.trim() === ''
        ? t('forms.marks.quickMarkRequired')
        : validateMarkInput(mark, maxScore, t);
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const saved = await saveMark(selectedStudent.studentId, mark.trim());
      if (!saved) {
        setError(t('forms.marks.failedSave'));
        return;
      }
      setSuccess(
        t('forms.marks.quickSaved', { name: selectedStudent.studentName }),
      );
      setSelectedStudent(null);
      setQuery('');
      setMark('');
      setActiveIndex(0);
      setSuggestionsOpen(true);
    } catch (saveError: unknown) {
      setError(getApiErrorMessage(saveError) ?? t('forms.marks.failedSave'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-border bg-white p-4">
      <p className="text-sm text-muted-foreground">
        {t('forms.marks.quickHint')}
      </p>
      <div className="grid gap-3 sm:grid-cols-[1fr_150px_auto] sm:items-end">
        <div className="relative">
          <label
            htmlFor="quick-student-search"
            className="mb-1 block text-sm font-medium"
          >
            {t('common.fields.student')}
          </label>
          <Search className="pointer-events-none absolute start-3 top-9 size-4 text-muted-foreground" />
          <Input
            id="quick-student-search"
            ref={searchRef}
            value={query}
            disabled={disabled || isSaving}
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showSuggestions}
            aria-controls={showSuggestions ? listId : undefined}
            aria-activedescendant={
              showSuggestions ? `${listId}-${highlightedIndex}` : undefined
            }
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedStudent(null);
              setActiveIndex(0);
              setSuggestionsOpen(true);
              setError(null);
              setSuccess(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && showSuggestions) {
                event.preventDefault();
                setSuggestionsOpen(false);
              } else if (
                (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
                matches.length > 0
              ) {
                event.preventDefault();
                if (!showSuggestions) {
                  setSuggestionsOpen(true);
                } else {
                  setActiveIndex(
                    (index) =>
                      (index +
                        (event.key === 'ArrowDown' ? 1 : -1) +
                        matches.length) %
                      matches.length,
                  );
                }
              } else if (event.key === 'Enter' && showSuggestions) {
                event.preventDefault();
                selectStudent(matches[highlightedIndex]);
              }
            }}
            placeholder={t('forms.marks.search')}
            className="ps-9"
          />
          {showSuggestions && (
            <div
              id={listId}
              role="listbox"
              aria-label={t('forms.marks.searchAria')}
              className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-md border border-border bg-white shadow-md"
            >
              {matches.map((student, index) => (
                <button
                  id={`${listId}-${index}`}
                  key={student.studentId}
                  type="button"
                  role="option"
                  aria-selected={index === highlightedIndex}
                  tabIndex={-1}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectStudent(student)}
                  className={`block w-full px-3 py-2 text-start text-sm hover:bg-secondary ${index === highlightedIndex ? 'bg-secondary' : ''}`}
                >
                  {student.studentName} · {student.studentId}
                </button>
              ))}
            </div>
          )}
        </div>
        <div>
          <label
            htmlFor="quick-mark"
            className="mb-1 block text-sm font-medium"
          >
            {t('common.fields.mark')} / {maxScore}
          </label>
          <Input
            id="quick-mark"
            ref={markRef}
            type="number"
            className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            min={0}
            max={maxScore}
            step="0.01"
            value={mark}
            disabled={!selectedStudent || disabled || isSaving}
            aria-invalid={Boolean(error)}
            onChange={(event) => {
              setMark(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void save();
              }
            }}
          />
        </div>
        <Button
          type="button"
          onClick={() => void save()}
          disabled={!selectedStudent || disabled || isSaving}
        >
          {isSaving ? t('forms.marks.saving') : t('forms.marks.quickSave')}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {success && (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-emerald-700"
        >
          <CheckCircle2 className="size-4" />
          {success}
        </p>
      )}
    </div>
  );
}
