"""Fake AI agent: asks which room first, then confirms, and reports which conversation it is in."""

import asyncio

from homeassistant.components import conversation
from homeassistant.helpers import intent


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([FakeAgent()])


class FakeAgent(conversation.ConversationEntity):
    _attr_name = "Fake AI"
    _attr_unique_id = "fake_ai"
    supported_languages = "*"

    async def _async_handle_message(self, user_input, chat_log):
        text = user_input.text
        if "slow" in text:
            await asyncio.sleep(4)
        turns = sum(1 for c in chat_log.content if c.role == "user")
        ask = "איזה אור" in text or "light?" in text
        reply = "broken voice" if "broken" in text else "באיזה חדר?" if ask else f"בוצע. turn {turns}"
        chat_log.async_add_assistant_content_without_tools(
            conversation.AssistantContent(agent_id=user_input.agent_id, content=reply)
        )
        response = intent.IntentResponse(language=user_input.language)
        response.async_set_speech(reply)
        return conversation.ConversationResult(
            response=response, conversation_id=chat_log.conversation_id, continue_conversation=ask
        )
