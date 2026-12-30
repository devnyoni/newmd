// plugins/addai.js
// XERO-MD - Add Meta AI to group (handler format)

import crypto from 'crypto';

let handler = async (m, { conn, from, reply, quoted }) => {
  const chatId = from || m.from || m.chat;

  if (!chatId || !chatId.endsWith('@g.us')) {
    return reply('✖ This command only works in groups');
  }

  try {
    const metaJid = '867051314767696@bot';

    await conn.groupParticipantsUpdate(chatId, [metaJid], 'add');

    const responseId = crypto.randomUUID();

    const content = {
      messageContextInfo: {
        deviceListMetadata: {},
        deviceListMetadataVersion: 2,
        botMetadata: {
          messageDisclaimerText: "✦ Meta AI",
          richResponseSourcesMetadata: {}
        }
      },
      botForwardedMessage: {
        message: {
          richResponseMessage: {
            messageType: 1,
            unifiedResponse: {
              data: Buffer.from(JSON.stringify({
                "response_id": responseId,
                "sections": [
                  {
                    "view_model": {
                      "primitive": {
                        "text": "✦ Meta AI Added Successfully!\n\n◉ AI Assistant is now in the group\n◉ You can chat with Meta AI\n◉ Mention @867051314767696 to interact\n\n✦ Created by Sila Tech",
                        "__typename": "GenAIMarkdownTextUXPrimitive"
                      },
                      "__typename": "GenAISingleLayoutViewModel"
                    }
                  },
                  {
                    "view_model": {
                      "primitive": {
                        "cta_text": "✦ Learn More",
                        "cta_type": "OPEN_URL",
                        "cta_url": "https://ai.meta.com",
                        "__typename": "GenAIFooterActionPrimitive"
                      },
                      "__typename": "GenAISingleLayoutViewModel"
                    }
                  }
                ]
              })).toString('base64')
            },
            contextInfo: {
              forwardingScore: 1,
              isForwarded: true,
              forwardedAiBotMessageInfo: {
                botJid: "0@bot"
              },
              forwardOrigin: 4
            }
          }
        }
      }
    };

    await conn.relayMessage(chatId, content, {});

  } catch (error) {
    console.error('[addai]', error);
    await reply(`✖ Failed to add Meta AI: ${error?.message || error}`);
  }
};

handler.tags = ['GROUP'];
handler.command = /^(addai|addmeta|addbot)$/i;
handler.owner = false;

export default handler;
