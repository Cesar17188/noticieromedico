import { Pipe, PipeTransform } from '@angular/core';

const MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

/**
 * Formatea fechas ISO al estilo exacto de Wix Blog en español
 * Ej: "11 nov 2026" o "11 nov" (formato corto)
 */
@Pipe({
  name: 'esDate',
  standalone: true,
})
export class EsDatePipe implements PipeTransform {
  transform(value: string | Date | undefined | null, format: 'full' | 'short' = 'full'): string {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';

    const day = date.getDate();
    const month = MONTHS_SHORT_ES[date.getMonth()];
    const year = date.getFullYear();

    if (format === 'short') {
      const currentYear = new Date().getFullYear();
      return year === currentYear ? `${day} ${month}` : `${day} ${month} ${year}`;
    }

    return `${day} ${month} ${year}`;
  }
}
