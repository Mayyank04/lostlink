export interface ItemCategorySpec {
  id: string;
  label: string;
  shortLabel: string;
  isSensitive?: boolean;
  privacyWarning?: string;
  suggestedFields?: string[];
}

/**
 * 15 configurable campus item categories (Section 15).
 * Sensitive categories trigger privacy & campus-security guidance in reporting forms.
 */
export const ITEM_CATEGORIES: ItemCategorySpec[] = [
  {
    id: 'electronics',
    label: 'Electronics (Laptops, Phones, Tablets)',
    shortLabel: 'Electronics',
    isSensitive: true,
    privacyWarning:
      'Never post device passcodes, IMEI numbers, or full serial numbers publicly. Keep identifying serial snippets in private ownership proof only.',
    suggestedFields: ['Device model', 'Case color', 'Approximate storage or screen size'],
  },
  {
    id: 'earphones',
    label: 'Earphones & Headphones',
    shortLabel: 'Earphones & Headphones',
    suggestedFields: ['Charging case color', 'Wired or wireless', 'Single bud or full set'],
  },
  {
    id: 'chargers',
    label: 'Chargers & Power Banks',
    shortLabel: 'Chargers',
    suggestedFields: ['Connector type (USB-C, Lightning, laptop brick)', 'Wattage or cable length'],
  },
  {
    id: 'bags',
    label: 'Bags & Backpacks',
    shortLabel: 'Bags',
    suggestedFields: ['Bag style (backpack, laptop sleeve, tote)', 'Compartment count or visible logo'],
  },
  {
    id: 'books',
    label: 'Books & Notebooks',
    shortLabel: 'Books & Notebooks',
    suggestedFields: ['Subject or course title', 'Cover color or binding type'],
  },
  {
    id: 'stationery',
    label: 'Stationery & Calculators',
    shortLabel: 'Stationery',
    suggestedFields: ['Item type (scientific calculator, pencil pouch, stylus)'],
  },
  {
    id: 'water_bottles',
    label: 'Water Bottles & Flasks',
    shortLabel: 'Water Bottles',
    suggestedFields: ['Material (insulated metal, plastic)', 'Cap style or visible stickers'],
  },
  {
    id: 'clothing',
    label: 'Clothing & Outerwear',
    shortLabel: 'Clothing',
    suggestedFields: ['Garment type (jacket, hoodie, cap)', 'Approximate size'],
  },
  {
    id: 'keys',
    label: 'Keys & Keychains',
    shortLabel: 'Keys',
    isSensitive: true,
    privacyWarning:
      'Never display hostel room numbers, flat numbers, or vehicle registration plates publicly. Keep key tag markings in private proof only.',
    suggestedFields: ['Number of keys', 'Keychain material (keep exact tag text private)'],
  },
  {
    id: 'wallets',
    label: 'Wallets & Purses',
    shortLabel: 'Wallets',
    isSensitive: true,
    privacyWarning:
      'Do not photograph or publish debit/credit cards, Aadhaar/PAN details, or cash counts. Deposit found wallets at the approved campus security desk whenever possible.',
    suggestedFields: ['Material (leather, fabric)', 'Exterior color (keep contents private)'],
  },
  {
    id: 'student_id',
    label: 'Student ID Cards',
    shortLabel: 'Student ID Cards',
    isSensitive: true,
    privacyWarning:
      'Cover or blur full enrollment numbers, barcodes, phone numbers, and faces in any photo. Deposit found ID cards at the approved security desk or campus office.',
    suggestedFields: ['Lanyard color', 'Card holder style (keep ID number private)'],
  },
  {
    id: 'documents',
    label: 'Documents & Folders',
    shortLabel: 'Documents',
    isSensitive: true,
    privacyWarning:
      'Never upload legible photos of official certificates, mark sheets, government IDs, or personal contact sheets.',
    suggestedFields: ['Folder color or document cover type (keep personal data private)'],
  },
  {
    id: 'accessories',
    label: 'Accessories (Watches, Eyewear, Umbrellas)',
    shortLabel: 'Accessories',
    suggestedFields: ['Strap or frame type', 'Case included or standalone'],
  },
  {
    id: 'sports',
    label: 'Sports Equipment',
    shortLabel: 'Sports Equipment',
    suggestedFields: ['Sport type (badminton, cricket, gym)', 'Grip color or cover'],
  },
  {
    id: 'other',
    label: 'Other Campus Belongings',
    shortLabel: 'Other',
    suggestedFields: ['Distinctive exterior appearance'],
  },
];

export const ITEM_CATEGORY_MAP: Record<string, ItemCategorySpec> = Object.fromEntries(
  ITEM_CATEGORIES.map((c) => [c.id, c])
);

export function isSensitiveCategory(category: string): boolean {
  return Boolean(ITEM_CATEGORY_MAP[category?.toLowerCase()]?.isSensitive);
}

/**
 * 12 configurable campus location categories (Section 8).
 * University administrators map verified campus building names to these categories.
 */
export const CAMPUS_LOCATION_CATEGORIES = [
  { id: 'academic_building', label: 'Academic Building' },
  { id: 'classroom', label: 'Classroom / Lecture Hall' },
  { id: 'laboratory', label: 'Laboratory' },
  { id: 'library', label: 'Library' },
  { id: 'cafeteria', label: 'Cafeteria / Dining Area' },
  { id: 'hostel_common_area', label: 'Hostel Common Area (No Private Rooms)' },
  { id: 'sports_facility', label: 'Sports Facility' },
  { id: 'auditorium', label: 'Auditorium / Seminar Hall' },
  { id: 'reception', label: 'Reception Desk' },
  { id: 'security_desk', label: 'Approved Security Desk' },
  { id: 'parking_area', label: 'Parking Area' },
  { id: 'other', label: 'Other Approved Campus Location' },
] as const;

/**
 * Found-item custody statuses (Section 14).
 */
export const CUSTODY_STATUS_OPTIONS = [
  {
    id: 'WITH_FINDER',
    label: 'With Finder',
    description: 'Currently kept safely by the student who found it; handover will occur at an approved campus location.',
  },
  {
    id: 'DEPOSITED_SECURITY_DESK',
    label: 'Deposited at Approved Security Desk',
    description: 'Turned in to authorized campus security personnel for supervised safekeeping.',
  },
  {
    id: 'DEPOSITED_LOST_FOUND_OFFICE',
    label: 'Deposited at Campus Lost-and-Found Office',
    description: 'Turned in to the designated university student affairs or lost-and-found office.',
  },
  {
    id: 'RETURNED_TO_OWNER',
    label: 'Returned to Verified Owner',
    description: 'Ownership verified and physical handover completed.',
  },
] as const;

export type CustodyStatusValue = (typeof CUSTODY_STATUS_OPTIONS)[number]['id'];
