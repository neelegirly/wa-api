"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.relayMessage = exports.sendStatusMentions = exports.sendMessage = void 0;
const Defaults_1 = require("../Defaults");
const Socket_1 = require("../Socket");
const phone_to_jid_1 = require("../Utils/phone-to-jid");
const Error_1 = require("../Error");
// 1.8.14: ungenutztes require("qrcode") entfernt — nicht deklariert, brach jede frische Installation ab
// 1.9.0: ungenutzte requires (mime, create-delay, is-exist) entfernt.

// 1.9.0: kein eigener Socket-Cache mehr. Der Cache hielt nach einer Wiederverbindung (oder Stopp +
// Neustart) den alten, geschlossenen Socket fest -> sendMessage scheiterte bis zum Prozess-Neustart.
// Die Sitzungs-Map ist selbst schon die Nachschlagetabelle.
function getCachedSession(sessionId) {
  const session = Socket_1.getSession(sessionId);
  if (!session) throw new Error_1.WhatsappError(Defaults_1.Messages.sessionNotFound(sessionId));
  return session;
}

// "+49 151 123-45", "0049 (151) 12345" -> "4915112345": Trennzeichen raus, fuehrendes + bzw. 00 weg.
function normalizePhoneNumber(value) {
  return String(value).trim().replace(/[\s\-().\/]/g, "").replace(/^(\+|00)/, "");
}

function toDestinationJid(jid) {
  const raw = String(jid == null ? "" : jid);
  return raw.includes("@") ? raw : (0, phone_to_jid_1.phoneToJid)({ to: normalizePhoneNumber(raw) });
}

/**
 * Universal sendMessage wrapper for all Baileys message types in JavaScript.
 *
 * @param {string} sessionId   Your multi-session identifier
 * @param {string} jid         Destination JID (user or group) or phone number
 * @param {object} content     AnyMessageContent payload
 * @param {object} [options]   MiscMessageGenerationOptions (quoted, mentions, etc.)
 * @returns {Promise<any>}
 */
async function sendMessage(sessionId, jid, content, options) {
  const session = getCachedSession(sessionId);

  // Convert phone number to JID if needed
  const destJid = toDestinationJid(jid);

  try {
    return await session.sendMessage(destJid, content, options || {});
  } catch (err) {
    // Wrap Baileys errors into WhatsappError for consistency
    throw new Error_1.WhatsappError(
      `Failed to send message to ${destJid}: ${err.message}`,
      { cause: err }
    );
  }
}

exports.sendMessage = sendMessage;
/**
 * Universal sendMessage wrapper for all Baileys message types in JavaScript.
 *
 * @param {string} sessionId   Your multi-session identifier
 * @param {string} jid         Destination JID (user or group) or phone number
 * @param {object} content     AnyMessageContent payload
 * @param {object} [options]   MiscMessageGenerationOptions (quoted, mentions, etc.)
 * @returns {Promise<any>}
 */
async function sendStatusMentions(sessionId, content, options) {
  const session = getCachedSession(sessionId);

  try {
    return await session.sendStatusMentions( content, options || {});
  } catch (err) {
    // Wrap Baileys errors into WhatsappError for consistency
    throw new Error_1.WhatsappError(
      `Failed to send message: ${err.message}`,
      { cause: err }
    );
  }
}

exports.sendStatusMentions = sendStatusMentions;
/**
 * Low-level relayMessage-Wrapper für Baileys.
 *
 * @param {string} sessionId - Deine Session-ID
 * @param {string} jid       - Ziel-JID oder Telefonnummer
 * @param {object} content   - das rohe Message-Node-Objekt
 * @param {object} options   - zusätzliche Relay-Optionen wie messageId, participant, additionalNodes, etc.
 *
 * @returns {Promise<string>} die gesendete Nachricht-ID
 */
async function relayMessage(sessionId, jid, content, options = {}) {
  const session = getCachedSession(sessionId);

  const destJid = toDestinationJid(jid);
  try {
    // Baileys-intern sendet hier direkt das XML-Stanza
    return await session.relayMessage(destJid, content, options);
  } catch (err) {
    throw new Error_1.WhatsappError(`Relay an ${destJid} fehlgeschlagen: ${err.message}`, { cause: err });
  }
}
exports.relayMessage = relayMessage;