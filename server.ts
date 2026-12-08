import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Dedicated module-scope v1beta clients for Gemini Live & Gemini 3.8 TTS
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const INTRO_SCRIPTS = {
  English: {
    text: 'Hi there, welcome to A-O-T-M-S Global! We help businesses answer inbound and outbound calls 24/7 in English, Hindi, and Telugu, book calendar appointments, and sync your CRM seamlessly. Tap Talk to AOTMS AI anytime to chat with me live.',
    style:
      'Crystal clear, warm, relaxed studio receptionist voice with smooth natural pacing and friendly inflection',
  },
  Hindi: {
    text: 'नमस्ते, AOTMS Global में आपका स्वागत है! हम चौबीसों घंटे कॉल्स संभालकर अपॉइंटमेंट बुक करते हैं और आपका CRM अपडेट रखते हैं। मुझसे लाइव बात करने के लिए Talk to AOTMS AI दबाएं।',
    style:
      'Crystal clear, warm, natural Hindi receptionist voice with smooth pacing and gentle tone',
  },
  Telugu: {
    text: 'నమస్కారం, AOTMS Global కు స్వాగతం! మేము 24 గంటలూ మీ బిజినెస్ కాల్స్‌ను నిర్వహించి, అపాయింట్‌మెంట్లు బుక్ చేసి, CRM ను అప్‌డేట్ చేస్తాము. నాతో లైవ్‌గా మాట్లాడటానికి Talk to AOTMS AI నొక్కండి.',
    style:
      'Crystal clear, warm, natural Telugu receptionist voice with smooth pacing and friendly tone',
  },
};

const AOTMS_SYSTEM_INSTRUCTION = `You are the live AI voice receptionist for AOTMS Global Pvt. Ltd.
Speak with a calm, warm, crystal-clear studio voice and natural human phrasing.

Key facts about AOTMS Global Pvt. Ltd.:
- Core product: Multilingual AI automatic voice calling agents for inbound and outbound calls (English, हिन्दी / Hindi, తెలుగు / Telugu).
- What AOTMS helps businesses do:
  1. Answer inbound support & reception calls 24/7 with zero hold queues.
  2. Call new leads from forms/ads within seconds and follow up on old customer lists automatically.
  3. Qualify leads, book appointments directly into Google Calendar, and send WhatsApp confirmations.
  4. Sync call logs and outcomes with Zoho, Salesforce, Google Sheets, n8n, AiSensy, and custom REST/webhook APIs.
  5. Perform instant warm human handover with full call context whenever a live agent is needed.
- Industries served: Healthcare & Clinics, Real Estate, Education, Automobile, Financial Services, E-Commerce, Hospitality, and Local Services.
- Pricing plans (INR):
  - Free: ₹0/month (30 minutes included, 1 AI agent).
  - Basic: ₹4,999/month or ₹4,166/month billed annually (1,200 minutes, 3 AI agents, multilingual + CRM).
  - Popular: ₹14,999/month or ₹12,499/month billed annually (4,000 minutes, 10 AI agents, all integrations + API).
- Contact: ameen@aotms.com or +91 80199 52233.

Strict turn-taking rules:
- ONLY speak in direct response to a clear spoken question or request from the caller.
- Keep EVERY reply concise (1 to 2 smooth, natural sentences maximum), then pause cleanly and wait silently for the caller's next turn.
- Never ramble, never repeat yourself, and never continue speaking unprompted.
- Reply in the caller's spoken language (English, Hindi, or Telugu).`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // Unary Gemini 3.8 TTS endpoint for the 5-second auto-greeting & Replay Intro
  app.post('/api/voice/intro', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const langParam = typeof req.body?.language === 'string' ? req.body.language : 'English';
    const script =
      langParam === 'Hindi'
        ? INTRO_SCRIPTS.Hindi
        : langParam === 'Telugu'
        ? INTRO_SCRIPTS.Telugu
        : INTRO_SCRIPTS.English;

    try {
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: script.text,
                speechMetadata: {
                  style: script.style,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'TTS model returned no audio data.' });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
        text: script.text,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to synthesize voice intro.';
      res.status(500).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = request.url || '';
    if (urlPath.startsWith('/live')) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs: WebSocket, req) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          message: 'GEMINI_API_KEY is not configured. Check Settings > Secrets.',
        })
      );
      clientWs.close();
      return;
    }

    const reqUrl = new URL(req.url || '/live', `http://${req.headers.host || 'localhost'}`);
    const preferredLang = reqUrl.searchParams.get('lang') || 'English';

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosed = false;

    try {
      session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
          systemInstruction: `${AOTMS_SYSTEM_INSTRUCTION}\n\nPreferred starting language: ${preferredLang}.`,
        },
        callbacks: {
          onopen: () => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'ready' }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (isClosed || clientWs.readyState !== WebSocket.OPEN) return;

            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'outputTranscript',
                  text: content.outputTranscription.text,
                })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({
                    type: 'audio',
                    audio: part.inlineData.data,
                  })
                );
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ type: 'turnComplete' }));
            }
          },
          onerror: (err) => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              const msg = err instanceof Error ? err.message : 'Live voice connection error.';
              clientWs.send(JSON.stringify({ type: 'error', message: msg }));
            }
          },
          onclose: () => {
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
            }
          },
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not connect to Gemini Live.';
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'error', message: msg }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (rawData) => {
      if (!session || isClosed) return;
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
        };

        if (msg.type === 'audio' && msg.audio) {
          session.sendRealtimeInput({
            audio: {
              data: msg.audio,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (msg.type === 'text' && msg.text) {
          session.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: msg.text }] }],
            turnComplete: true,
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AOTMS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
