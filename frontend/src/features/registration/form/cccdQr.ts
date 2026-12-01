export interface CccdQrFields {
  cccd: string;
  fullName: string;
  birthDate: string;
  gender: 'Nam' | 'Nữ';
}

export function parseCccdQr(raw: string): CccdQrFields | null {
  const [cccd, ...fields] = raw.trim().split('|').map((field) => field.trim());
  // A card can include both an old CMND and a canceled personal ID.
  let firstDetail = 0;
  while (firstDetail < 2 && /^(?:\d{9}|\d{12})?$/.test(fields[firstDetail] ?? '')) firstDetail++;
  const [name, date, sex, residence] = fields.slice(firstDetail);
  if (residence === undefined || !/^\d{12}$/.test(cccd) || !name || name.length > 100) return null;
  if (!/^[\p{Script=Latin}\p{M} .’'-]+$/u.test(name) || !/\p{Script=Latin}/u.test(name)) return null;

  const dateParts = /^(\d{2})([/-]?)(\d{2})\2(\d{4})$/.exec(date ?? '');
  const gender = sex?.normalize('NFC').toLowerCase();
  if (!dateParts || (gender !== 'nam' && gender !== 'nữ')) return null;

  const [, day, , month, year] = dateParts;
  const birthDate = `${year}-${month}-${day}`;
  const parsedDate = new Date(`${birthDate}T00:00:00Z`);
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== birthDate) return null;

  return {
    cccd,
    fullName: name.normalize('NFC').toUpperCase(),
    birthDate,
    gender: gender === 'nam' ? 'Nam' : 'Nữ',
  };
}
