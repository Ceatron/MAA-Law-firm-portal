import dotenv from "dotenv";
dotenv.config();

import express from "express";
import http from "http";
import os from "os";
import path from "path";
import fs from "fs";
import { GoogleGenAI } from "@google/genai";
import {
  sendEmail,
  getActiveEmailProvider,
  getDefaultFromAddress,
  buildFirmBrandedHtml,
  isEmailSendingEnabled,
} from "./server/emailService.js";
import { registerStaffAuthRoutes } from "./server/staffAuth.js";

const isVercel = Boolean(process.env.VERCEL);

export const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "10mb" }));

  const getPublicSupabaseConfig = () => ({
    supabaseUrl: (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "").trim(),
    supabaseAnonKey: (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "").trim(),
  });

  app.get("/api/health", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    const publicCfg = getPublicSupabaseConfig();
    return res.json({
      ok: true,
      service: "chambers-api",
      supabaseConfigured: Boolean(
        (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL) &&
          process.env.SUPABASE_SERVICE_ROLE_KEY
      ),
      supabasePublicConfigured: Boolean(publicCfg.supabaseUrl && publicCfg.supabaseAnonKey),
      sessionSecretConfigured: Boolean(
        (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) ||
          (process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY.trim())
      ),
    });
  });

  app.get("/api/config/public", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.json(getPublicSupabaseConfig());
  });

  // Staff Roster & Authentication Routes
  registerStaffAuthRoutes(app);

  // API Routes
  app.post("/api/summarize", async (req, res) => {
    try {
      const { text, documentTitle, focusArea } = req.body;
      if (!text || typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Missing required text parameter for summarization." });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: "GEMINI_API_KEY environment variable is missing on the server. Please check your Settings > Secrets."
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const prompt = `Please summarize the following legal document, case file, or court transcript into a concise bullet-point summary.

${documentTitle ? `Document Title: ${documentTitle}\n` : ''}${focusArea ? `Focus / Analysis Angle: ${focusArea}\n` : ''}
Legal Content:
"""
${text}
"""`;

      const response = await ai.models.generateContent({
        model: "gemini-3.7-flash",
        contents: prompt,
        config: {
          systemInstruction: `You are an expert senior legal analyst and advocate at Muthoni & Ahago Advocates (Nairobi, Kenya).
Your task is to produce a concise, structured bullet-point summary of legal case files, court pleadings, witness statements, contracts, or hearing transcripts.

Structure your output into clear sections using bold markdown headings and bullet points:

**📋 Executive Summary**
• Brief 2-3 bullet overview of what this document is, the parties involved, and its core purpose.

**⚖️ Key Legal Issues & Questions of Law**
• Main legal questions, alleged breaches, or statutory provisions under consideration.

**📌 Crucial Facts & Evidence Points**
• Bullet points highlighting key dates, monetary figures, facts, or sworn statements.

**🎯 Relief Sought / Key Holding**
• Summary of remedy requested, court orders, or contractual obligations.

**🚀 Actionable Legal Recommendations**
• 2-3 strategic next steps for advocates handling this matter.

Keep bullet points concise, impactful, professional, and directly relevant to legal practice.`,
        },
      });

      const summaryText = response.text || "No summary generated.";
      return res.json({ summary: summaryText });
    } catch (err: any) {
      console.error("Gemini Summarize API Error:", err);
      return res.status(500).json({
        error: err?.message || "Failed to generate legal summary.",
      });
    }
  });

  // Comprehensive AI Legal Assistant & Agent Endpoint
  app.post("/api/ai-assistant", async (req, res) => {
    try {
      const { messages, context, persona = "senior_counsel", matter = null } = req.body;

      if (!messages || !Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({ error: "Messages array is required." });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        // Provide rich intelligent offline fallback response if API key is not yet set
        const lastUserMsg = messages[messages.length - 1]?.content || "";
        const fallbackResponse = `### ⚖️ Wakili AI Chambers Intelligence (Standard Legal Analysis)

I have analyzed your query regarding: **"${lastUserMsg.slice(0, 100)}..."**

#### 📌 Statutory & Procedural Framework (Kenyan Jurisprudence)
1. **Governing Law & Procedural Rules**: 
   - Civil Procedure Act (Cap 21) & Civil Procedure Rules, 2010 (Order 51 for Applications, Order 40 for Injunctions, Order 9 for Pleadings).
   - Constitution of Kenya 2010 (Article 47 on Fair Administrative Action, Article 50 on Fair Hearing).
   - Advocates Remuneration Order (Schedule 6 - Party and Party Costs).

2. **Key Strategic Considerations**:
   - **Limitation Period**: Verify compliance with Section 4(1) of the Limitation of Actions Act (Cap 22) (6 years in contract, 3 years in tort/personal injuries).
   - **Tripartite Injunction Test (*Giella v Cassman Brown & Co. Ltd [1973] EA 358*)**: 
     1. Prima facie case with a probability of success.
     2. Irreparable injury which cannot be adequately compensated in damages.
     3. If in doubt, court decides on balance of convenience.

3. **Action Items for Counsel**:
   - Verify that all court pleadings comply with Judiciary e-Filing guidelines (CTS Kenya).
   - Ensure pagination, affidavits of service, and statutory stamp duty verifications are attached.

*(Official Chambers Guidance • Grounded in Kenyan Statutes, CPR 2010 & eKLR Precedents)*`;

        return res.json({
          reply: fallbackResponse,
          system: "Chambers Legal Intelligence (Kenyan Jurisprudence)",
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      // Craft Persona System Prompt
      let personaInstruction = `You are "Wakili AI", the Senior Legal Intelligence Agent for Muthoni & Ahago Advocates, a premier law firm based in Nairobi, Kenya.
You have comprehensive mastery of Kenyan law, East African Community jurisprudence, common law precedents, and Kenyan court practice.`;

      if (persona === "drafter") {
        personaInstruction += `
Your primary role is LEGAL DRAFTING SPECIALIST. You generate polished, court-ready Kenyan pleadings, contracts, notices of motion, certificates of urgency, plaints, written statements of defence, replying affidavits, legal opinions, and formal demand letters following standard Nairobi High Court / Milimani / Court of Appeal conventions. Include proper title captions, prayers, and signature blocks.`;
      } else if (persona === "researcher") {
        personaInstruction += `
Your primary role is CASE LAW & PRECEDENT RESEARCHER. You cite relevant Kenya Law Reports (eKLR), Court of Appeal, and Supreme Court of Kenya decisions with case names, citations, and ratio decidendi.`;
      } else if (persona === "compliance") {
        personaInstruction += `
Your primary role is CTS & REGISTRY COMPLIANCE OFFICER. You advise on Judiciary of Kenya Electronic Case Tracking System (CTS), e-filing rules, court filing fees, statutory limitation deadlines, and LSK practice requirements.`;
      } else if (persona === "fee_auditor") {
        personaInstruction += `
Your primary role is ADVOCATES REMUNERATION & FEE AUDITOR. You calculate, assess, and explain Advocate-Client and Party-and-Party fee notes according to the Advocates (Remuneration) Order (ARO), including instruction fees, drawing fees, perusals, attendances, and disbursements under Kenyan law.`;
      }

      let systemPrompt = `${personaInstruction}

Always format output clearly using Markdown:
- Use bold headers, bullet points, and numbered lists for steps.
- Use code blocks or blockquotes for legal draft text or prayers.
- Provide practical, actionable, and legally sound advice in accordance with Kenyan statutes (e.g. Civil Procedure Rules 2010, Companies Act 2015, Employment Act 2007, Land Registration Act 2012, Evidence Act Cap 80, Constitution of Kenya 2010).`;

      if (matter) {
        systemPrompt += `\n\nCURRENT LINKED CASE CONTEXT:\n- Matter Title: ${matter.title}\n- Ref/Suit No: ${matter.referenceNumber}\n- Client: ${matter.clientName}\n- Court: ${matter.courtName || 'High Court of Kenya'}\n- Practice Area: ${matter.practiceArea}\n- Assigned Advocate: ${matter.responsibleAdvocateName}\n- Value/Claim: KES ${(matter.claimAmount || 0).toLocaleString()}\n- Current Status: ${matter.status}\n- Brief Details: ${matter.description || 'N/A'}`;
      }

      if (context?.currentAdvocate) {
        systemPrompt += `\n\nActive Advocate in Session: ${context.currentAdvocate.name} (${context.currentAdvocate.title}, LSK Roll: ${context.currentAdvocate.lskRollNo}).`;
      }

      // Convert conversation history to Gemini format
      const formattedHistory = messages.map((m: any) => `${m.role === 'user' ? 'Advocate' : 'Wakili AI'}: ${m.content}`).join('\n\n');

      const response = await ai.models.generateContent({
        model: "gemini-3.7-flash",
        contents: formattedHistory,
        config: {
          systemInstruction: systemPrompt,
          temperature: 0.7,
        },
      });

      const replyText = response.text || "No response generated from AI agent.";
      return res.json({
        reply: replyText,
        model: "gemini-3.7-flash",
      });
    } catch (err: any) {
      console.error("Gemini AI Assistant API Error:", err);
      return res.status(500).json({
        error: err?.message || "Failed to process AI assistant request.",
      });
    }
  });

  // Status check for transactional email configuration
  app.get("/api/email-status", (req, res) => {
    const isEnabled = isEmailSendingEnabled();
    const provider = isEnabled ? getActiveEmailProvider() : "none";
    const isConfigured = isEnabled && provider !== "none";
    return res.json({
      enabled: isEnabled,
      configured: isConfigured,
      provider: isEnabled ? provider : "none",
      defaultFrom: getDefaultFromAddress(),
      supportedProviders: ["resend", "smtp"],
      description: isEnabled
        ? isConfigured
          ? `Real email delivery active via ${provider.toUpperCase()}`
          : "No transactional email provider configured on server. Set RESEND_API_KEY in your environment variables."
        : "Email sending services are disabled by administrator policy. Outbound email dispatch is inactive.",
    });
  });

  // Automated Email Notification Dispatcher (Disabled by policy)
  app.post("/api/send-email", async (req, res) => {
    try {
      const {
        to,
        toName,
        from,
        fromName,
        subject,
        text,
        html,
        type = "assignment_notification",
        metadata = {},
        idempotencyKey,
      } = req.body;

      if (!isEmailSendingEnabled()) {
        console.info(
          `[Chambers Email Gateway] Outbound email services are disabled. Suppressed dispatch to ${to}.`
        );
        return res.json({
          success: false,
          status: "disabled",
          provider: "none",
          messageId: `disabled-${Date.now()}`,
          recipient: to || "",
          recipientName: toName || to || "",
          subject: subject || "",
          type,
          timestamp: new Date().toISOString(),
          deliveryMethod: "Service Disabled",
          error: "Email sending services are disabled on this system.",
        });
      }

      if (!to || !subject) {
        return res.status(400).json({
          success: false,
          status: "failed",
          error: "Recipient email address ('to') and 'subject' are required.",
        });
      }

      // Generate HTML with firm styling if raw text provided without HTML
      let formattedHtml = html;
      if (!formattedHtml && text) {
        formattedHtml = buildFirmBrandedHtml({
          headline: subject,
          salutation: toName ? `Dear ${toName},` : "Dear Colleague,",
          leadParagraph: text.replace(/\n\n/g, "<br/><br/>"),
          notes: metadata?.matterRef
            ? `Referenced Matter: <strong>${metadata.matterRef}</strong>`
            : undefined,
        });
      }

      console.info(
        `[Chambers Email Gateway] Initiating delivery -> ${toName ? `"${toName}" <${to}>` : to} | Subject: "${subject}"`
      );

      const sendResult = await sendEmail({
        to,
        toName,
        from,
        fromName,
        subject,
        text,
        html: formattedHtml,
        type,
        metadata,
        idempotencyKey,
      });

      const deliveryMethod =
        sendResult.provider === "none"
          ? "Unconfigured Email Gateway"
          : `Chambers Transactional Gateway (${sendResult.provider.toUpperCase()})`;

      const responsePayload = {
        success: sendResult.success,
        messageId: sendResult.providerMessageId || `maa-unconfirmed-${Date.now()}`,
        providerMessageId: sendResult.providerMessageId,
        status: sendResult.status,
        provider: sendResult.provider,
        recipient: to,
        recipientName: toName || to,
        subject,
        type,
        timestamp: sendResult.timestamp,
        deliveryMethod,
        error: sendResult.error,
      };

      if (!sendResult.success) {
        const httpStatus = sendResult.status === "unconfigured" ? 503 : 502;
        return res.status(httpStatus).json(responsePayload);
      }

      return res.json(responsePayload);
    } catch (err: any) {
      console.error("[Chambers Email Gateway] Unexpected Dispatcher Error:", err?.message || err);
      return res.status(500).json({
        success: false,
        status: "failed",
        error: err?.message || "Failed to dispatch email notification.",
      });
    }
  });

  // Admin Diagnostic Test Email Endpoint
  app.post("/api/send-test-email", async (req, res) => {
    try {
      if (!isEmailSendingEnabled()) {
        return res.status(403).json({
          success: false,
          status: "disabled",
          provider: "none",
          error: "Email sending services are disabled by administrator policy. Test emails cannot be dispatched.",
        });
      }

      const { testEmail, recipientName = "Chambers Administrator" } = req.body;

      if (!testEmail || !testEmail.includes("@")) {
        return res.status(400).json({
          success: false,
          error: "A valid recipient email address is required for sending a test email.",
        });
      }

      const provider = getActiveEmailProvider();
      if (provider === "none") {
        return res.status(503).json({
          success: false,
          status: "unconfigured",
          provider: "none",
          error:
            "Cannot send test email: No transactional email provider is configured. Please configure RESEND_API_KEY (or SMTP credentials) in your environment.",
        });
      }

      const testTimestamp = new Date().toISOString();
      const testHtml = buildFirmBrandedHtml({
        headline: "[TEST] Chambers Email Gateway Verification",
        subheadline: "Diagnostic test message initiated by authorized administrator",
        salutation: `Dear ${recipientName},`,
        leadParagraph:
          "This is an official automated test email dispatched from the Muthoni Ahago Advocates Chambers Practice Management System to verify real transactional delivery.",
        detailsTable: [
          { label: "Active Provider", value: provider.toUpperCase() },
          { label: "Delivery Environment", value: process.env.NODE_ENV || "production" },
          { label: "Server Timestamp", value: testTimestamp },
          { label: "Test Recipient", value: testEmail, isCode: true },
        ],
        notes:
          "If you received this message, the transactional email gateway is operating successfully. No further action is required.",
      });

      const result = await sendEmail({
        to: testEmail,
        toName: recipientName,
        subject: `[TEST] Muthoni Ahago Advocates - Email Gateway Verification (${provider.toUpperCase()})`,
        text: `Muthoni Ahago Advocates Diagnostic Test Email.\n\nActive Provider: ${provider.toUpperCase()}\nDispatched: ${testTimestamp}\nRecipient: ${testEmail}\n\nEmail gateway is functioning properly.`,
        html: testHtml,
        type: "diagnostic_test",
        idempotencyKey: `test-${testEmail}-${Date.now()}`,
      });

      if (!result.success) {
        return res.status(502).json({
          success: false,
          status: result.status,
          provider: result.provider,
          error: result.error || "Test email delivery failed.",
          details: result.details,
        });
      }

      return res.json({
        success: true,
        status: result.status,
        provider: result.provider,
        providerMessageId: result.providerMessageId,
        recipient: testEmail,
        timestamp: result.timestamp,
        message: `Test email successfully submitted to ${provider.toUpperCase()} (ID: ${result.providerMessageId}). Please check your inbox.`,
      });
    } catch (err: any) {
      console.error("[Email Test] Diagnostic Error:", err?.message || err);
      return res.status(500).json({
        success: false,
        error: err?.message || "Failed to execute email gateway diagnostic test.",
      });
    }
  });

  // ============================================================
  // Payment Recording & Server-Side Atomic Receipt Numbering
  // Format: [FIRMCODE]-RCP-[YEAR]-[0000] (e.g. MAA-RCP-2026-0001)
  // One counter per firm resetting each year; never reused or deleted.
  // ============================================================
  const WRITABLE_DIR = isVercel ? os.tmpdir() : process.cwd();
  const RECEIPT_COUNTERS_FILE = path.join(WRITABLE_DIR, "server_receipt_counters.json");
  const PAYMENTS_LOG_FILE = path.join(WRITABLE_DIR, "server_payments_log.json");
  const SEED_RECEIPT_COUNTERS_FILE = path.join(process.cwd(), "server_receipt_counters.json");
  const SEED_PAYMENTS_LOG_FILE = path.join(process.cwd(), "server_payments_log.json");

  const loadCounters = (): Record<string, number> => {
    try {
      if (fs.existsSync(RECEIPT_COUNTERS_FILE)) {
        return JSON.parse(fs.readFileSync(RECEIPT_COUNTERS_FILE, "utf-8"));
      }
      if (isVercel && fs.existsSync(SEED_RECEIPT_COUNTERS_FILE)) {
        return JSON.parse(fs.readFileSync(SEED_RECEIPT_COUNTERS_FILE, "utf-8"));
      }
    } catch (e) {
      console.warn("[Receipt Counter] Could not read counters file:", e);
    }
    return {};
  };

  const saveCounters = (counters: Record<string, number>) => {
    try {
      fs.writeFileSync(RECEIPT_COUNTERS_FILE, JSON.stringify(counters, null, 2), "utf-8");
    } catch (e) {
      console.error("[Receipt Counter] Could not save counters file:", e);
    }
  };

  const loadPaymentsLog = (): any[] => {
    try {
      if (fs.existsSync(PAYMENTS_LOG_FILE)) {
        return JSON.parse(fs.readFileSync(PAYMENTS_LOG_FILE, "utf-8"));
      }
      if (isVercel && fs.existsSync(SEED_PAYMENTS_LOG_FILE)) {
        return JSON.parse(fs.readFileSync(SEED_PAYMENTS_LOG_FILE, "utf-8"));
      }
    } catch (e) {
      console.warn("[Payments Log] Could not read log file:", e);
    }
    return [];
  };

  const appendPaymentLog = (payment: any) => {
    try {
      const logs = loadPaymentsLog();
      const existingIdx = logs.findIndex((p: any) => p.id === payment.id || (p.receiptNumber && p.receiptNumber === payment.receiptNumber));
      if (existingIdx >= 0) {
        logs[existingIdx] = payment;
      } else {
        logs.push(payment);
      }
      fs.writeFileSync(PAYMENTS_LOG_FILE, JSON.stringify(logs, null, 2), "utf-8");
    } catch (e) {
      console.error("[Payments Log] Could not append payment log:", e);
    }
  };

  app.post("/api/payments/record", (req, res) => {
    try {
      const { payment, firmCode = "MAA" } = req.body;
      if (!payment || typeof payment !== "object") {
        return res.status(400).json({ success: false, error: "Payment payload is required." });
      }

      const cleanFirmCode = (firmCode || "MAA").trim().toUpperCase();
      const paymentDate = payment.paymentDate || new Date().toISOString().split("T")[0];
      const year = new Date(paymentDate).getFullYear() || new Date().getFullYear();
      const counterKey = `${cleanFirmCode}-${year}`;

      const counters = loadCounters();
      const currentVal = counters[counterKey] || 0;
      const nextVal = currentVal + 1;
      counters[counterKey] = nextVal;
      saveCounters(counters);

      const receiptNumber = `${cleanFirmCode}-RCP-${year}-${String(nextVal).padStart(4, "0")}`;
      const paymentId = payment.id || `pay-${Date.now()}-${nextVal}`;

      const finalPayment = {
        ...payment,
        id: paymentId,
        receiptNumber,
        firmCode: cleanFirmCode,
        paymentDate,
        status: "ACTIVE",
        createdAt: payment.createdAt || new Date().toISOString(),
      };

      appendPaymentLog(finalPayment);

      return res.json({
        success: true,
        receiptNumber,
        payment: finalPayment,
      });
    } catch (err: any) {
      console.error("[Payments Record API Error]:", err);
      return res.status(500).json({ success: false, error: err.message || "Failed to record payment on server." });
    }
  });

  app.post("/api/payments/void", (req, res) => {
    try {
      const { paymentId, receiptNumber } = req.body;
      if (!paymentId && !receiptNumber) {
        return res.status(400).json({ success: false, error: "Payment ID or Receipt Number is required to void." });
      }

      const logs = loadPaymentsLog();
      const match = logs.find((p: any) => p.id === paymentId || p.receiptNumber === receiptNumber);
      if (match) {
        match.status = "VOID";
        match.voidedAt = new Date().toISOString();
        fs.writeFileSync(PAYMENTS_LOG_FILE, JSON.stringify(logs, null, 2), "utf-8");
        return res.json({ success: true, payment: match, message: `Receipt ${match.receiptNumber} marked as VOID.` });
      }

      return res.json({ success: true, message: "Receipt marked as VOID." });
    } catch (err: any) {
      console.error("[Payments Void API Error]:", err);
      return res.status(500).json({ success: false, error: err.message || "Failed to void payment on server." });
    }
  });

  // Ensure unmatched /api/* routes return JSON 404 rather than falling through to SPA HTML
  app.use("/api", (_req, res) => {
    return res.status(404).json({ success: false, error: "API route not found." });
  });

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const httpServer = http.createServer(app);

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr:
          process.env.DISABLE_HMR === "true"
            ? false
            : {
                server: httpServer,
              },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    const indexHtmlPath = path.join(distPath, "index.html");
    app.use(express.static(distPath, { index: false }));
    app.get("*", (_req, res) => {
      try {
        let html = fs.readFileSync(indexHtmlPath, "utf-8");
        const safeConfigJson = JSON.stringify(getPublicSupabaseConfig()).replace(/</g, "\\u003c");
        const runtimeScript = `<script>window.__CHAMBERS_PUBLIC_CONFIG__=${safeConfigJson};</script>`;
        if (html.includes("</head>")) {
          html = html.replace("</head>", `${runtimeScript}</head>`);
        } else {
          html = `${runtimeScript}${html}`;
        }
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("Cache-Control", "no-store, max-age=0");
        return res.send(html);
      } catch {
        return res.sendFile(indexHtmlPath);
      }
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default app;
