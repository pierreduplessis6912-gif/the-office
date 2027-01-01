// The names of the pages the orb can be asked to open (page-open.ts). A file of its own that imports nothing, so no module waits for another.
/** Every page that can be asked for, by the key the app knows it by (app: live_home.dart pageDoor), and what it is called. tools/engine-page.test.js holds the two together. */
export const OPENS: Record<string, string> = {
  debtors: "Who owes you", creditors: "Who you owe", people: "People", customers: "Customers", suppliers: "Suppliers", leads: "Leads", cases: "Service cases", quotes: "Quotes", jobs: "Jobs", marketing: "Marketing", off: "Who is off", assets: "Vehicles and tools",
  invoices: "Invoices", bills: "Bills", expenses: "Expenses", payments: "Payments", credits: "Credit and debit notes", the_bank: "The bank", the_books: "The books", insights: "How is business", same_sort: "Which products are the same sort", stock_now: "Stock", items: "The stock list", orders: "Orders", deliveries: "Deliveries",
  inbox: "Inbox", papers: "Papers", calendar: "The calendar", to_do: "Your to-do list", approve: "What waits for you", attention: "What needs attention", settings: "Settings", business_card: "Your business card", links: "Links you sent", business_details: "Your business details", find: "Find",
};
/** The papers with a number of their own, by what people call them, and where they are looked for. */
export const PAPERS = { invoice: "invoices", quote: "quotes", order: "orders", bill: "bills", expense: "expenses", credit: "credits" } as const;
