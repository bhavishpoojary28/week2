export type ApiPerson = {
  _id: string;
  name: string;
  createdAt?: string;
};

export type ApiExpense = {
  _id: string;
  description: string;
  amount: number;
  paidBy: string;
  participants?: string[];
  date: string;
  createdAt?: string;
};

export type ExpensePayload = {
  description: string;
  amount: number;
  paidBy: string;
  participants?: string[];
  date?: string;
};

const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: { "Content-Type": "application/json", ...options?.headers },
      ...options,
    });
  } catch {
    throw new Error("Unable to reach the SplitEasy server. Make sure the backend is running.");
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Non-JSON response handled below
  }

  if (!response.ok) {
    const errorMessage =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : `Request failed with status ${response.status}.`;
    throw new Error(errorMessage);
  }

  return data as T;
}

export function fetchPeople() {
  return request<ApiPerson[]>("/api/people");
}

export function createPerson(name: string) {
  return request<ApiPerson>("/api/people", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function removePerson(id: string) {
  return request<{ message: string; deletedExpensesCount: number }>(`/api/people/${id}`, {
    method: "DELETE",
  });
}

export function fetchExpenses() {
  return request<ApiExpense[]>("/api/expenses");
}

export function createExpense(payload: ExpensePayload) {
  return request<ApiExpense>("/api/expenses", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateExpense(id: string, payload: Partial<ExpensePayload>) {
  return request<ApiExpense>(`/api/expenses/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function removeExpense(id: string) {
  return request<{ message: string }>(`/api/expenses/${id}`, {
    method: "DELETE",
  });
}
