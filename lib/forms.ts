/** Questionnaires and review forms. Safe to import on the client. */

export type QuestionType = "short" | "paragraph" | "email" | "phone" | "number" | "choice" | "checkbox" | "dropdown" | "rating" | "scale" | "date" | "section";

export interface Question {
  id: string;
  type: QuestionType;
  label: string;
  help?: string;
  required?: boolean;
  options?: string[];
  /** Used for name / email / phone so responses can become leads. */
  role?: "name" | "email" | "phone";
}

export interface FormSettings {
  confirmation?: string;
  /** Notify these people on each response; empty means everyone with Leads access. */
  notify?: string[];
  /** Offer a "Make this a lead" button on responses. */
  leadCapture?: boolean;
}

export interface FormTemplate {
  id: string;
  name: string;
  blurb: string;
  kind: "Review" | "Feedback" | "Intake" | "Requirements" | "Internal";
  title: string;
  description: string;
  questions: Omit<Question, "id">[];
  settings?: FormSettings;
}

export const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: "short", label: "Short answer" },
  { value: "paragraph", label: "Paragraph" },
  { value: "choice", label: "Multiple choice" },
  { value: "checkbox", label: "Checkboxes" },
  { value: "dropdown", label: "Dropdown" },
  { value: "rating", label: "Star rating (1–5)" },
  { value: "scale", label: "Recommend scale (0–10)" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "section", label: "Section heading" },
];

const q = (label: string, type: QuestionType, extra: Partial<Omit<Question, "id" | "label" | "type">> = {}): Omit<Question, "id"> => ({ label, type, required: false, ...extra });
const contact = [
  q("Your name", "short", { required: true, role: "name" }),
  q("Phone or WhatsApp", "phone", { required: true, role: "phone" }),
  q("Email", "email", { role: "email" }),
];

export const FORM_TEMPLATES: FormTemplate[] = [
  {
    id: "viewing-feedback",
    name: "Viewing feedback",
    kind: "Feedback",
    blurb: "Send after a viewing to learn what landed and what the next step is.",
    title: "How was your viewing?",
    description: "Thank you for viewing with Kaara. Two minutes of your thoughts helps us find you the right home faster.",
    questions: [
      ...contact,
      q("Which property did you view?", "short"),
      q("Overall, how did the property feel?", "rating", { required: true }),
      q("How well did it match what you asked for?", "rating", { required: true }),
      q("What did you like most?", "checkbox", { options: ["Location", "Layout and space", "Finishes", "Natural light", "Amenities", "Security", "Price", "Views"] }),
      q("Anything that put you off?", "paragraph"),
      q("Where are you now?", "choice", { required: true, options: ["Ready to make an offer", "Want a second viewing", "Want to see similar options", "Not for me"] }),
      q("How was your Kaara agent?", "rating"),
    ],
    settings: { confirmation: "Thank you. Your agent will be in touch about next steps.", leadCapture: true },
  },
  {
    id: "stay-review",
    name: "Staycation guest review",
    kind: "Review",
    blurb: "After check-out: ratings for each part of the stay, and permission to quote them.",
    title: "Tell us about your stay",
    description: "We hope you enjoyed your stay. Your review helps the host and future guests.",
    questions: [
      ...contact.slice(0, 1),
      q("Where did you stay?", "short", { required: true }),
      q("Overall stay", "rating", { required: true }),
      q("Cleanliness", "rating", { required: true }),
      q("Accuracy of the listing", "rating", { required: true }),
      q("Check-in", "rating"),
      q("Location", "rating"),
      q("Value for money", "rating"),
      q("How likely are you to recommend Kaara stays to a friend?", "scale", { required: true }),
      q("What made the stay special, or what should we fix?", "paragraph"),
      q("May we share your review on our website?", "choice", { required: true, options: ["Yes, with my first name", "Yes, anonymously", "No, keep it private"] }),
      q("Email for a returning-guest offer", "email", { role: "email" }),
    ],
    settings: { confirmation: "Thank you for staying with Kaara. We read every review." },
  },
  {
    id: "seller-intake",
    name: "Seller or landlord intake",
    kind: "Intake",
    blurb: "Owners describe the property they want to sell, let or list as a stay.",
    title: "List your property with Kaara",
    description: "Tell us about your property. A Kaara agent will call to arrange a visit and photography.",
    questions: [
      ...contact,
      q("What would you like to do?", "choice", { required: true, options: ["Sell", "Let long term", "List as a short stay", "Not sure yet"] }),
      q("Property type", "dropdown", { required: true, options: ["Apartment", "Townhouse", "Standalone house", "Villa", "Land", "Commercial"] }),
      q("Area or estate", "short", { required: true }),
      q("Bedrooms", "number"),
      q("Asking price or rent (KES)", "number"),
      q("Ownership documents", "choice", { options: ["Title deed in my name", "Sectional title", "Lease", "In progress", "Prefer to discuss"] }),
      q("When is it available?", "date"),
      q("Link to photos or a video, if you have one", "short"),
      q("Anything else we should know?", "paragraph"),
    ],
    settings: { confirmation: "Thank you. A Kaara agent will call you within one working day.", leadCapture: true },
  },
  {
    id: "buyer-requirements",
    name: "Buyer or tenant requirements",
    kind: "Requirements",
    blurb: "Capture exactly what someone is looking for before you search.",
    title: "What are you looking for?",
    description: "Tell us what matters and we will shortlist homes that fit, including ones not yet online.",
    questions: [
      ...contact,
      q("Are you buying or renting?", "choice", { required: true, options: ["Buying", "Renting", "Short stay"] }),
      q("Budget (KES)", "number", { required: true }),
      q("Preferred areas", "checkbox", { options: ["Kilimani", "Westlands", "Lavington", "Kileleshwa", "Runda", "Karen", "Riverside", "Upper Hill", "Other"] }),
      q("Bedrooms", "dropdown", { options: ["Studio", "1", "2", "3", "4", "5+"] }),
      q("Must-haves", "checkbox", { options: ["Parking", "Lift", "Pool", "Gym", "Backup power", "Borehole", "Pet friendly", "Furnished", "Garden"] }),
      q("When do you want to move?", "date"),
      q("How will you pay?", "choice", { options: ["Cash", "Mortgage", "Payment plan", "Not sure yet"] }),
      q("Anything else?", "paragraph"),
    ],
    settings: { confirmation: "Thank you. We will send a shortlist soon.", leadCapture: true },
  },
  {
    id: "client-satisfaction",
    name: "Client satisfaction",
    kind: "Review",
    blurb: "After a deal closes: how Kaara did, and a testimonial if they are happy.",
    title: "How did we do?",
    description: "Congratulations on your new home. We would value a few minutes of honest feedback.",
    questions: [
      ...contact.slice(0, 1),
      q("How likely are you to recommend Kaara?", "scale", { required: true }),
      q("Your agent's knowledge of the market", "rating"),
      q("Speed and clarity of communication", "rating"),
      q("How smoothly the paperwork went", "rating"),
      q("What could we have done better?", "paragraph"),
      q("A sentence we could quote", "paragraph", { help: "Optional. Only used if you allow it below." }),
      q("May we publish your words?", "choice", { required: true, options: ["Yes, with my name", "Yes, with my first name", "No"] }),
    ],
    settings: { confirmation: "Thank you for choosing Kaara." },
  },
  {
    id: "scout-report",
    name: "Field scout report",
    kind: "Internal",
    blurb: "For the team: log a property found in the field from a phone.",
    title: "Property found",
    description: "Log a property you found. It goes straight to the Kaara team.",
    questions: [
      q("Your name", "short", { required: true, role: "name" }),
      q("Property name or building", "short", { required: true }),
      q("Location or map pin", "short", { required: true }),
      q("Listing type", "choice", { required: true, options: ["Sale", "Rent", "Stay"] }),
      q("Owner or caretaker phone", "phone", { role: "phone" }),
      q("Price or rate (KES)", "number"),
      q("Condition", "rating"),
      q("Notes", "paragraph"),
    ],
    settings: { confirmation: "Logged. Thank you." },
  },
];

export const newId = () => Math.random().toString(36).slice(2, 10);
export const withIds = (questions: Omit<Question, "id">[]): Question[] => questions.map((question) => ({ ...question, id: newId() }));

export type Answers = Record<string, string | string[] | number>;

/** Checks answers against the questions. Returns cleaned answers or the first problem. */
export function validateAnswers(questions: Question[], raw: Record<string, unknown>): { ok: true; answers: Answers } | { ok: false; error: string; field: string } {
  const answers: Answers = {};
  for (const question of questions) {
    if (question.type === "section") continue;
    const value = raw[question.id];
    const empty = value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length);
    if (empty) {
      if (question.required) return { ok: false, error: `“${question.label}” is required.`, field: question.id };
      continue;
    }
    switch (question.type) {
      case "checkbox": {
        const list = (Array.isArray(value) ? value : [value]).map(String).filter((item) => question.options?.includes(item));
        if (question.required && !list.length) return { ok: false, error: `Choose at least one for “${question.label}”.`, field: question.id };
        answers[question.id] = list;
        break;
      }
      case "choice":
      case "dropdown":
        if (!question.options?.includes(String(value))) return { ok: false, error: `Choose an option for “${question.label}”.`, field: question.id };
        answers[question.id] = String(value);
        break;
      case "rating":
      case "scale": {
        const number = Number(value);
        const max = question.type === "rating" ? 5 : 10;
        const min = question.type === "rating" ? 1 : 0;
        if (!Number.isInteger(number) || number < min || number > max) return { ok: false, error: `Pick a score for “${question.label}”.`, field: question.id };
        answers[question.id] = number;
        break;
      }
      case "number": {
        const number = Number(String(value).replace(/[, ]/g, ""));
        if (!Number.isFinite(number)) return { ok: false, error: `“${question.label}” must be a number.`, field: question.id };
        answers[question.id] = number;
        break;
      }
      case "email":
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))) return { ok: false, error: "Enter a valid email address.", field: question.id };
        answers[question.id] = String(value).trim().toLowerCase().slice(0, 200);
        break;
      case "phone":
        if (String(value).replace(/\D/g, "").length < 7) return { ok: false, error: "Enter a valid phone number.", field: question.id };
        answers[question.id] = String(value).trim().slice(0, 40);
        break;
      default:
        answers[question.id] = String(value).slice(0, question.type === "paragraph" ? 5000 : 500);
    }
  }
  return { ok: true, answers };
}

/** An average score for the response list: star ratings as-is, 0–10 scales halved. */
export function responseScore(questions: Question[], answers: Answers) {
  const scores = questions.flatMap((question) => {
    const value = answers[question.id];
    if (typeof value !== "number") return [];
    if (question.type === "rating") return [value];
    if (question.type === "scale") return [value / 2];
    return [];
  });
  return scores.length ? Math.round((scores.reduce((sum, value) => sum + value, 0) / scores.length) * 10) / 10 : null;
}

export function answerText(question: Question, value: Answers[string] | undefined) {
  if (value === undefined) return "";
  if (Array.isArray(value)) return value.join(", ");
  if (question.type === "rating") return `${"★".repeat(Number(value))}${"☆".repeat(5 - Number(value))} (${value}/5)`;
  if (question.type === "scale") return `${value}/10`;
  return String(value);
}
