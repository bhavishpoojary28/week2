import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  createExpense, createPerson, fetchExpenses, fetchPeople,
  removeExpense, removePerson, updateExpense,
} from "./api";
import type { ApiExpense, ApiPerson } from "./api";
import {
  formatExpenseDate, maxTotal, money, paiseToAmountString, parseAmount,
  rupeesToPaise, settle, sortExpensesByDate, splitShares, summarize, toDateInputValue,
} from "./expenses";
import type { Expense } from "./expenses";
import "./App.css";

const navigation = [
  { id: "dashboard", label: "Dashboard", icon: "▦" },
  { id: "group", label: "My Group", icon: "◎" },
  { id: "expenses", label: "Expenses", icon: "≡" },
];

function Avatar({ name, index }: { name: string; index: number }) {
  return <span className={`avatar avatar-${index % 4}`} aria-hidden="true">{Array.from(name)[0]?.toUpperCase()}</span>;
}

function App() {
  const [people, setPeople] = useState<ApiPerson[]>([]);
  const [rawExpenses, setRawExpenses] = useState<ApiExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [serverError, setServerError] = useState("");

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState("");
  const [paidBy, setPaidBy] = useState("");
  const [excluded, setExcluded] = useState<string[]>([]);
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");

  const [groupMessage, setGroupMessage] = useState("");
  const [expenseMessage, setExpenseMessage] = useState("");
  const [historyMessage, setHistoryMessage] = useState("");
  const [busyAction, setBusyAction] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDescription, setEditDescription] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editPaidBy, setEditPaidBy] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editExcluded, setEditExcluded] = useState<string[]>([]);
  const [editMessage, setEditMessage] = useState("");

  const [activeMenu, setActiveMenu] = useState(() => window.location.hash.slice(1) || "dashboard");

  useEffect(() => {
    const updateNavigation = () => setActiveMenu(window.location.hash.slice(1) || "dashboard");
    window.addEventListener("hashchange", updateNavigation);
    return () => window.removeEventListener("hashchange", updateNavigation);
  }, []);

  const applyLoadedData = useCallback((loadedPeople: ApiPerson[], loadedExpenses: ApiExpense[]) => {
    setPeople(loadedPeople);
    setRawExpenses(loadedExpenses);
    setServerError("");
    setPaidBy(current => {
      if (current && loadedPeople.some(person => person.name === current)) return current;
      return loadedPeople[0]?.name ?? "";
    });
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [loadedPeople, loadedExpenses] = await Promise.all([fetchPeople(), fetchExpenses()]);
      applyLoadedData(loadedPeople, loadedExpenses);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Failed to load data from server.");
    } finally {
      setLoading(false);
    }
  }, [applyLoadedData]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchPeople(), fetchExpenses()])
      .then(([loadedPeople, loadedExpenses]) => {
        if (!cancelled) applyLoadedData(loadedPeople, loadedExpenses);
      })
      .catch(error => {
        if (!cancelled) {
          setServerError(error instanceof Error ? error.message : "Failed to load data from server.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyLoadedData]);

  function retryLoad() {
    setLoading(true);
    void loadData();
  }

  const members = people.map(person => person.name);
  const expenses: Expense[] = rawExpenses.map(item => ({
    id: item._id,
    description: item.description,
    amountPaise: rupeesToPaise(item.amount),
    paidBy: item.paidBy,
    participants: item.participants && item.participants.length > 0
      ? item.participants
      : (members.length > 0 ? members : [item.paidBy]),
    date: item.date,
  }));

  const sortedExpenses = sortExpensesByDate(expenses, sortOrder);
  const participants = members.filter(member => !excluded.includes(member));
  const amountPaise = parseAmount(amount);
  const preview = splitShares(amountPaise, participants);
  const { total, average, balances } = summarize({ members, expenses });
  const payments = settle(balances);

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 30) {
      setGroupMessage("Enter a name of 1–30 characters.");
      return;
    }
    if (members.some(member => member.toLowerCase() === trimmed.toLowerCase())) {
      setGroupMessage("A member with that name already exists.");
      return;
    }

    setBusyAction(true);
    setGroupMessage("");
    try {
      const created = await createPerson(trimmed);
      setName("");
      if (!paidBy) setPaidBy(created.name);
      await loadData();
    } catch (error) {
      setGroupMessage(error instanceof Error ? error.message : "Could not add member.");
    } finally {
      setBusyAction(false);
    }
  }

  async function deleteMember(person: ApiPerson) {
    setBusyAction(true);
    setGroupMessage("");
    setHistoryMessage("");
    try {
      await removePerson(person._id);
      setExcluded(current => current.filter(item => item !== person.name));
      if (editingId) {
        const stillExists = rawExpenses.some(exp => exp._id === editingId && exp.paidBy !== person.name);
        if (!stillExists) setEditingId(null);
      }
      await loadData();
    } catch (error) {
      setGroupMessage(error instanceof Error ? error.message : "Could not remove member.");
    } finally {
      setBusyAction(false);
    }
  }

  async function addExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let error = "";
    if (!members.length) error = "Add at least one group member first.";
    else if (!description.trim() || description.trim().length > 120) error = "Enter a description of 1–120 characters.";
    else if (!amountPaise) error = "Enter a positive amount with up to two decimal places, such as 250.50.";
    else if (amountPaise > maxTotal - total) error = `Group spending cannot exceed ${money(maxTotal)}.`;
    else if (!members.includes(paidBy)) error = "Choose a group member as the payer.";
    else if (!participants.length) error = "Select at least one member under Split Between.";

    setExpenseMessage(error);
    if (error) return;

    setBusyAction(true);
    try {
      await createExpense({
        description: description.trim(),
        amount: amountPaise / 100,
        paidBy,
        participants,
        ...(expenseDate ? { date: new Date(`${expenseDate}T12:00:00`).toISOString() } : {}),
      });
      setDescription("");
      setAmount("");
      setExpenseDate("");
      setExcluded([]);
      await loadData();
    } catch (err) {
      setExpenseMessage(err instanceof Error ? err.message : "Could not save expense.");
    } finally {
      setBusyAction(false);
    }
  }

  function startEditing(expense: Expense) {
    setEditingId(expense.id);
    setEditDescription(expense.description);
    setEditAmount(paiseToAmountString(expense.amountPaise));
    setEditPaidBy(members.includes(expense.paidBy) ? expense.paidBy : (members[0] ?? ""));
    setEditDate(toDateInputValue(expense.date));
    setEditExcluded(members.filter(member => !expense.participants.includes(member)));
    setEditMessage("");
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>, expenseId: string) {
    event.preventDefault();
    const editAmountPaise = parseAmount(editAmount);
    const editParticipants = members.filter(member => !editExcluded.includes(member));
    let error = "";
    if (!editDescription.trim() || editDescription.trim().length > 120) {
      error = "Enter a description of 1–120 characters.";
    } else if (!editAmountPaise) {
      error = "Enter a positive amount with up to two decimal places.";
    } else if (!members.includes(editPaidBy)) {
      error = "Choose a group member as the payer.";
    } else if (!editParticipants.length) {
      error = "Select at least one participant.";
    }

    setEditMessage(error);
    if (error) return;

    setBusyAction(true);
    try {
      await updateExpense(expenseId, {
        description: editDescription.trim(),
        amount: editAmountPaise / 100,
        paidBy: editPaidBy,
        participants: editParticipants,
        ...(editDate ? { date: new Date(`${editDate}T12:00:00`).toISOString() } : {}),
      });
      setEditingId(null);
      await loadData();
    } catch (err) {
      setEditMessage(err instanceof Error ? err.message : "Could not update expense.");
    } finally {
      setBusyAction(false);
    }
  }

  async function deleteExpense(expenseId: string) {
    setBusyAction(true);
    setHistoryMessage("");
    try {
      await removeExpense(expenseId);
      if (editingId === expenseId) setEditingId(null);
      await loadData();
    } catch (error) {
      setHistoryMessage(error instanceof Error ? error.message : "Could not delete expense.");
    } finally {
      setBusyAction(false);
    }
  }

  const statistics = [
    { label: "Total Spent", value: money(total), detail: "All group expenses", icon: "₹", tone: "violet" },
    { label: "Average Share", value: money(average), detail: "Total divided by group size", icon: "÷", tone: "blue" },
    { label: "Total Expenses", value: expenses.length, detail: "Saved in MongoDB", icon: "≡", tone: "orange" },
    { label: "Group Members", value: members.length, detail: "People in your group", icon: "◎", tone: "green" },
  ];

  return (
    <div className="app">
      <aside className="sidebar">
        <a className="brand" href="#dashboard"><span className="brand-icon">S</span> SplitEasy</a>
        <nav aria-label="Workspace">
          {navigation.map(({ id, label, icon }) => (
            <a key={id} href={`#${id}`} className={`nav-item ${activeMenu === id ? "active" : ""}`}
              aria-current={activeMenu === id ? "location" : undefined}>
              <span aria-hidden="true">{icon}</span>{label}
            </a>
          ))}
        </nav>
        <div className="sidebar-account">
          <span className="account-avatar" aria-hidden="true">DB</span>
          <div><strong>MongoDB Ledger</strong><small>{serverError ? "Server offline" : "Synced with API"}</small></div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar" id="dashboard">
          <h1>Dashboard</h1><span className="project-label">Week 2 · Full Stack</span>
        </header>
        <section className="welcome">
          <div><h2>Good times. Shared bills.</h2><p>Track expenses, split costs and save everything in MongoDB.</p></div>
          <span className="welcome-icon" aria-hidden="true">⇄</span>
        </section>

        {loading && (
          <div className="status-banner loading-banner" role="status" aria-live="polite">
            Loading people and expenses from the server...
          </div>
        )}

        {serverError && (
          <div className="status-banner error-banner" role="alert">
            <span>{serverError}</span>
            <button type="button" className="secondary" onClick={retryLoad} disabled={loading}>
              Retry
            </button>
          </div>
        )}

        <section className="stats" aria-label="Spending statistics">
          {statistics.map(({ label, value, detail, icon, tone }) => (
            <article className="stat-card" key={label}>
              <div className="stat-top"><h2>{label}</h2><span className={`stat-icon ${tone}`} aria-hidden="true">{icon}</span></div>
              <strong className="stat-value">{value}</strong><small>{detail}</small>
            </article>
          ))}
        </section>

        <div className="content-grid">
          <section className="panel" id="group">
            <div className="panel-heading">
              <div><h2>Your Group</h2><p>Removing a member also removes their expenses.</p></div>
              <span className="count">{members.length} {members.length === 1 ? "member" : "members"}</span>
            </div>
            {people.length ? (
              <ul className="rows">
                {people.map((person, index) => (
                  <li className="person-row" key={person._id}>
                    <Avatar name={person.name} index={index} />
                    <strong className="person-name">{person.name}</strong>
                    <button type="button" className="danger" aria-label={`Remove ${person.name}`}
                      disabled={busyAction} onClick={() => void deleteMember(person)}>Remove</button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty-state"><strong>No members yet</strong><p>Add people below to start tracking expenses.</p></div>
            )}
            <form className="add-member" onSubmit={addMember}>
              <label htmlFor="member-name">New member</label>
              <div className="member-fields">
                <input id="member-name" value={name} maxLength={30} placeholder="Enter a name"
                  onChange={event => { setName(event.target.value); setGroupMessage(""); }} />
                <button className="primary" type="submit" disabled={busyAction}>Add member</button>
              </div>
            </form>
            {groupMessage && <p className="message" role="alert">{groupMessage}</p>}
          </section>

          <section className="panel" id="expenses">
            <div className="panel-heading"><div><h2>Add Expense</h2><p>Record who paid and who shared the cost.</p></div></div>
            <form className="expense-form" onSubmit={addExpense}>
              <div className="expense-top-fields">
                <label className="field">Expense description
                  <input value={description} maxLength={120} placeholder="e.g. Dinner"
                    onChange={event => setDescription(event.target.value)} />
                </label>
                <label className="field">Date (optional)
                  <input type="date" value={expenseDate}
                    onChange={event => setExpenseDate(event.target.value)} />
                </label>
              </div>
              <div className="expense-fields">
                <label className="field">Amount (₹)
                  <input value={amount} inputMode="decimal" placeholder="0.00" maxLength={20}
                    onChange={event => setAmount(event.target.value)} />
                </label>
                <label className="field">Who paid?
                  <select value={paidBy} onChange={event => setPaidBy(event.target.value)} disabled={!members.length}>
                    {members.length
                      ? members.map(member => <option key={member} value={member}>{member}</option>)
                      : <option value="">Add members first</option>}
                  </select>
                </label>
              </div>
              <fieldset className="split">
                <legend>Split Between</legend>
                <div className="split-actions">
                  <button type="button" onClick={() => setExcluded([])} disabled={!members.length}>Select All</button>
                  <button type="button" onClick={() => setExcluded([...members])} disabled={!members.length}>Deselect All</button>
                </div>
                <div className="participants">
                  {members.map(member => (
                    <label className="participant" key={member}>
                      <input type="checkbox" checked={!excluded.includes(member)} onChange={event =>
                        setExcluded(event.target.checked ? excluded.filter(item => item !== member) : [...excluded, member])} />
                      <span>{member}</span>
                    </label>
                  ))}
                </div>
                <div className="preview" aria-live="polite">
                  {!members.length ? <p>Add group members to split an expense.</p>
                    : !participants.length ? <p>Select at least one member.</p>
                      : !amountPaise ? <p>Enter an amount to preview each share.</p>
                        : <ul>{preview.map(({ name: memberName, paise }) => <li key={memberName}><span>{memberName}</span><strong>{money(paise)}</strong></li>)}</ul>}
                </div>
              </fieldset>
              {expenseMessage && <p className="message" role="alert">{expenseMessage}</p>}
              <button className="primary" type="submit" disabled={busyAction || !members.length}>Add Expense</button>
            </form>
          </section>
        </div>

        <section className="panel history">
          <div className="panel-heading">
            <div><h2>Recent Expenses</h2><p>Sorted by date and persisted in MongoDB.</p></div>
            <div className="history-controls">
              <button type="button" className="sort-toggle"
                onClick={() => setSortOrder(current => current === "newest" ? "oldest" : "newest")}>
                Date: {sortOrder === "newest" ? "Newest first" : "Oldest first"}
              </button>
              <span className="count">{expenses.length} {expenses.length === 1 ? "expense" : "expenses"}</span>
            </div>
          </div>
          {historyMessage && <p className="message" role="alert">{historyMessage}</p>}
          {sortedExpenses.length ? (
            <ul className="rows">
              {sortedExpenses.map(expense => (
                <li className="expense-item" key={expense.id}>
                  {editingId === expense.id ? (
                    <form className="edit-expense-form" onSubmit={event => void saveEdit(event, expense.id)}>
                      <div className="edit-grid">
                        <label className="field">Description
                          <input value={editDescription} maxLength={120}
                            onChange={event => setEditDescription(event.target.value)} />
                        </label>
                        <label className="field">Amount (₹)
                          <input value={editAmount} inputMode="decimal" maxLength={20}
                            onChange={event => setEditAmount(event.target.value)} />
                        </label>
                        <label className="field">Paid by
                          <select value={editPaidBy} onChange={event => setEditPaidBy(event.target.value)}>
                            {members.map(member => <option key={member} value={member}>{member}</option>)}
                          </select>
                        </label>
                        <label className="field">Date
                          <input type="date" value={editDate}
                            onChange={event => setEditDate(event.target.value)} />
                        </label>
                      </div>
                      <div className="edit-participants">
                        {members.map(member => (
                          <label className="participant" key={member}>
                            <input type="checkbox" checked={!editExcluded.includes(member)} onChange={event =>
                              setEditExcluded(event.target.checked
                                ? editExcluded.filter(item => item !== member)
                                : [...editExcluded, member])} />
                            <span>{member}</span>
                          </label>
                        ))}
                      </div>
                      {editMessage && <p className="message" role="alert">{editMessage}</p>}
                      <div className="edit-actions">
                        <button type="submit" className="primary" disabled={busyAction}>Save</button>
                        <button type="button" className="secondary" onClick={() => setEditingId(null)} disabled={busyAction}>Cancel</button>
                      </div>
                    </form>
                  ) : (
                    <div className="expense-row">
                      <div>
                        <div className="expense-title-line">
                          <strong>{expense.description}</strong>
                          {expense.date && <span className="date-pill">{formatExpenseDate(expense.date)}</span>}
                        </div>
                        <small>Paid by {expense.paidBy} · Split between {expense.participants.join(", ")}</small>
                      </div>
                      <strong className="row-money">{money(expense.amountPaise)}</strong>
                      <div className="row-actions">
                        <button type="button" className="secondary" aria-label={`Edit ${expense.description}`}
                          disabled={busyAction} onClick={() => startEditing(expense)}>Edit</button>
                        <button type="button" className="danger" aria-label={`Delete ${expense.description}`}
                          disabled={busyAction} onClick={() => void deleteExpense(expense.id)}>Delete</button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : <div className="empty-state"><strong>No expenses yet</strong><p>Add your first expense to see it here.</p></div>}
        </section>

        <section className="panel">
          <div className="panel-heading"><div><h2>Balance Overview</h2><p>See who owes and who gets money back.</p></div></div>
          {balances.length ? (
            <ul className="rows">
              {balances.map(({ name: memberName, paid, share, net }, index) => (
                <li className="person-row" key={memberName}>
                  <Avatar name={memberName} index={index} />
                  <div className="person-name"><strong>{memberName}</strong><small>Paid {money(paid)} · Share {money(share)}</small></div>
                  <div className="balance-result">
                    <strong className={net > 0 ? "positive" : net < 0 ? "negative" : ""}>{money(Math.abs(net))}</strong>
                    <small>{net > 0 ? "Gets back" : net < 0 ? "Owes" : "Settled"}</small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state"><strong>No balances yet</strong><p>Add group members to calculate balances.</p></div>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading"><div><h2>Smart Settlement</h2><p>Suggested payments based on current balances.</p></div></div>
          {payments.length ? <ul className="rows">
            {payments.map(({ from, to, paise }) => (
              <li className="payment-row" key={JSON.stringify([from, to])}>
                <div><strong>{from}</strong> pays <strong>{to}</strong></div>
                <strong className="row-money">{money(paise)}</strong>
              </li>
            ))}
          </ul> : <div className="empty-state settled"><strong>All Settled</strong><p>No payments are required.</p></div>}
        </section>

        <footer>SplitEasy · CodGen MERN Full Stack Virtual Internship</footer>
      </main>
    </div>
  );
}

export default App;
