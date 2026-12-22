export type Frequency = 'weekly' | 'monthly';

export interface House {
  id: string;
  name: string;
  city: string | null;
  lat: number | null;
  lon: number | null;
  timezone: string | null;
  temp_unit: 'celsius' | 'fahrenheit';
  background_url: string | null;
  pickups?: Pickup[] | null; // null or missing: the built-in schedule
  photo_every?: number; // TV photos on every Nth time around; 0: never. Missing until the photo SQL has been run.
}

/** A trash, recycling, etc. collection. */
export interface Pickup {
  name: string;
  icon: string;
  days: number[]; // 0-6, Sunday first
  week?: number | null; // 2 = only the 2nd such weekday of the month
}

export interface HouseSecret {
  house_id: string;
  join_code: string;
  display_token: string;
  wifi_name?: string | null;
  wifi_password?: string | null;
}

export interface Person {
  id: string;
  house_id: string;
  name: string;
  color: string;
  avatar_url: string | null;
  created_at: string;
}

export interface Chore {
  id: string;
  house_id: string;
  name: string;
  frequency: Frequency;
  assignee_id: string | null;
  notes: string | null;
  // Missing until the chore schedule SQL has been run.
  turns?: string[] | null; // housemates who take turns, in order; otherwise always assignee_id
  due_day?: number | null; // 0-6, Sunday first; 7: last day of the month (monthly only); null: any time in the week or month
  due_week?: number | null; // monthly: the 1st-4th due_day of the month
  every?: number; // every N weeks or months
  starts_on?: string | null;
  created_at: string;
}

export interface ChoreDone {
  id: string;
  house_id: string;
  chore_id: string;
  period_key: string;
  done_by: string | null;
  done_at: string;
}

export interface Expense {
  id: string;
  house_id: string;
  description: string;
  amount_cents: number;
  paid_by: string;
  split_between: string[];
  date: string;
  kind: 'expense' | 'settle_up';
  created_at: string;
}

/** An expense that adds itself to the history every month. */
export interface RecurringExpense {
  id: string;
  house_id: string;
  description: string;
  amount_cents: number;
  paid_by: string;
  split_between: string[];
  day_of_month: number;
  next_date: string;
  created_at: string;
}

export interface HouseEvent {
  id: string;
  house_id: string;
  title: string;
  date: string; // YYYY-MM-DD
  kind: 'birthday' | 'event';
  repeats_yearly: boolean;
  has_year: boolean;
  notes: string | null;
  created_at: string;
}

export interface FunItem {
  id: string;
  house_id: string;
  title: string;
  done: boolean;
  created_at: string;
}

export interface Announcement {
  id: string;
  house_id: string;
  text: string;
  author_id: string | null; // null: from the house itself
  expires_at: string | null;
  created_at: string;
}

export interface DinnerPick {
  id: string;
  house_id: string;
  date: string;
  meal: string;
  created_at: string;
}

export interface DinnerIdea {
  id: string;
  house_id: string;
  name: string;
  created_at: string;
}

/** A picture in the TV album. */
export interface Photo {
  id: string;
  house_id: string;
  path: string; // in the house-photos bucket
  added_by: string | null;
  created_at: string;
}

/** Subset of an Open-Meteo forecast response (temperatures always in °C). */
export interface WeatherData {
  current?: { time: string; temperature_2m: number; weather_code: number; is_day?: number };
  hourly?: { time: string[]; temperature_2m: number[]; weather_code: number[] };
  daily?: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[] };
}

export interface Tables {
  person: Person[];
  chore: Chore[];
  chore_done: ChoreDone[];
  expense: Expense[];
  recurring_expense: RecurringExpense[];
  event: HouseEvent[];
  fun_item: FunItem[];
  announcement: Announcement[];
  dinner_pick: DinnerPick[];
  dinner_idea: DinnerIdea[];
  photo: Photo[];
}

export type TableName = keyof Tables;
export type Row<T extends TableName> = Tables[T][number];

export const TABLE_NAMES: TableName[] = [
  'person', 'chore', 'chore_done', 'expense', 'recurring_expense', 'event', 'fun_item', 'announcement', 'dinner_pick', 'dinner_idea', 'photo',
];

export const emptyTables = (): Tables => ({
  person: [], chore: [], chore_done: [], expense: [], recurring_expense: [], event: [], fun_item: [], announcement: [], dinner_pick: [], dinner_idea: [], photo: [],
});
