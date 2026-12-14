export type Expense = {
  id: string;
  description: string;
  amountPaise: number;
  paidBy: string;
  participants: string[];
  date?: string;
};

export const rupeesToPaise = (amount: number) => Math.round(amount * 100);
export const paiseToAmountString = (paise: number) => {
  const value = (paise / 100).toFixed(2);
  return value.endsWith(".00") ? value.slice(0, -3) : value;
};

export function formatExpenseDate(dateValue?: string) {
  if (!dateValue) return "";
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

export function toDateInputValue(dateValue?: string) {
  if (!dateValue) return "";
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

export function sortExpensesByDate<T extends { date?: string }>(
  items: T[],
  order: "newest" | "oldest" = "newest"
) {
  return [...items].sort((a, b) => {
    const timeA = a.date ? new Date(a.date).getTime() : 0;
    const timeB = b.date ? new Date(b.date).getTime() : 0;
    return order === "newest" ? timeB - timeA : timeA - timeB;
  });
}

export type Workspace = { members: string[]; expenses: Expense[] };
export const storageKey = "spliteasy-workspace";
export const minMembers = 2;
export const maxMembers = 6;
export const maxTotal = 1_000_000_000_000;
const defaults = ["Aman", "Riya", "Karan"];
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
export const money = (paise: number) => currency.format(paise / 100);

export function parseAmount(input: string) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) return 0;
  const paise = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(paise) && paise <= maxTotal ? paise : 0;
}

export function memberError(members: string[], name: string) {
  if (!name.trim() || name.trim().length > 30) return "Enter a name of 1–30 characters.";
  if (members.some(member => member.toLowerCase() === name.trim().toLowerCase())) {
    return "A member with that name already exists.";
  }
  if (members.length >= maxMembers) return "The group already has six members.";
  return "";
}

export function removalError({ members, expenses }: Workspace, name: string) {
  if (members.length <= minMembers) return "Keep at least two members in the group.";
  if (expenses.some(expense => expense.paidBy === name || expense.participants.includes(name))) {
    return "Delete expenses involving this member before removing them.";
  }
  return "";
}

export function splitShares(amountPaise: number, participants: string[]) {
  if (participants.length === 0) return [];
  const base = Math.floor(amountPaise / participants.length);
  const remainder = amountPaise % participants.length;
  return participants.map((name, index) => ({
    name,
    paise: base + (index < remainder ? 1 : 0),
  }));
}

export function summarize({ members, expenses }: Workspace) {
  const balances = new Map(members.map(name => [name, { name, paid: 0, share: 0, net: 0 }]));
  let total = 0;
  for (const expense of expenses) {
    total += expense.amountPaise;
    const payer = balances.get(expense.paidBy);
    if (payer) payer.paid += expense.amountPaise;
    for (const { name, paise } of splitShares(expense.amountPaise, expense.participants)) {
      const member = balances.get(name);
      if (member) member.share += paise;
    }
  }
  for (const member of balances.values()) member.net = member.paid - member.share;
  return {
    total,
    average: members.length ? Math.round(total / members.length) : 0,
    balances: [...balances.values()],
  };
}

export function settle(balances: { name: string; net: number }[]) {
  const debtors = balances.filter(member => member.net < 0).map(member => ({ ...member }));
  const creditors = balances.filter(member => member.net > 0).map(member => ({ ...member }));
  const payments: { from: string; to: string; paise: number }[] = [];

  // Clear exact matches first, then clear the largest outstanding balances.
  for (const debtor of debtors) {
    const creditor = creditors.find(member => member.net === -debtor.net);
    if (!creditor) continue;
    payments.push({ from: debtor.name, to: creditor.name, paise: creditor.net });
    debtor.net = creditor.net = 0;
  }
  const owing = debtors.filter(member => member.net < 0).sort((a, b) => a.net - b.net);
  const owed = creditors.filter(member => member.net > 0).sort((a, b) => b.net - a.net);
  let i = 0;
  let j = 0;
  while (i < owing.length && j < owed.length) {
    const debtor = owing[i];
    const creditor = owed[j];
    const paise = Math.min(-debtor.net, creditor.net);
    payments.push({ from: debtor.name, to: creditor.name, paise });
    debtor.net += paise;
    creditor.net -= paise;
    if (debtor.net === 0) i++;
    if (creditor.net === 0) j++;
  }
  return payments;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

export function loadWorkspace(storage: Pick<Storage, "getItem">): Workspace {
  const read = (key: string): unknown => {
    try {
      const value = storage.getItem(key);
      return value === null ? undefined : JSON.parse(value);
    } catch {
      return undefined;
    }
  };
  const current = record(read(storageKey));
  const rawMembers = current?.members ?? read("spliteasy-friends");
  const rawExpenses = current?.expenses ?? read("spliteasy-expenses");
  const members: string[] = [];
  const includeMember = (value: unknown) => {
    if (typeof value === "string" && !memberError(members, value)) members.push(value.trim());
  };
  if (Array.isArray(rawMembers)) rawMembers.forEach(includeMember);

  const findMember = (value: unknown) => typeof value === "string"
    ? members.find(name => name.toLowerCase() === value.trim().toLowerCase())
    : undefined;

  const hadSavedMembers = members.length > 0;
  if (!hadSavedMembers) defaults.forEach(includeMember);
  // The old UI only blocked removing payers. Recover payer names when space permits.
  if (Array.isArray(rawExpenses)) {
    for (const item of rawExpenses) {
      const row = record(item);
      if (row && typeof row.amount === "number" && row.amount > 0 && typeof row.description === "string" && row.description.trim()) {
        includeMember(row.paidBy);
      }
    }
  }
  const legacyParticipants = [...members];
  if (members.length < minMembers) {
    for (const name of defaults) {
      includeMember(name);
      if (members.length >= minMembers) break;
    }
  }

  const expenses: Expense[] = [];
  const ids = new Set<string>();
  let total = 0;
  if (Array.isArray(rawExpenses)) {
    for (const item of rawExpenses) {
      const row = record(item);
      if (!row || typeof row.description !== "string" || !row.description.trim()) continue;
      const paidBy = findMember(row.paidBy);
      const amountPaise = typeof row.amountPaise === "number" ? row.amountPaise
        : typeof row.amount === "number" ? Math.round(row.amount * 100) : 0;
      if (!paidBy || !Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > maxTotal - total) continue;

      const participants = Array.isArray(row.participants)
        ? row.participants.map(findMember)
        : typeof row.amount === "number" ? legacyParticipants : [];
      if (!participants.length || participants.some(name => name === undefined)) continue;
      const uniqueParticipants = [...new Set(participants)] as string[];
      let id = typeof row.id === "number" || typeof row.id === "string" ? String(row.id) : "";
      while (!id || ids.has(id)) id = `recovered-${expenses.length}-${id}`;
      ids.add(id);
      total += amountPaise;
      expenses.push({ id, description: row.description.trim(), amountPaise, paidBy, participants: uniqueParticipants });
    }
  }
  return { members, expenses };
}

export function saveWorkspace(storage: Pick<Storage, "setItem">, workspace: Workspace) {
  storage.setItem(storageKey, JSON.stringify(workspace));
}
