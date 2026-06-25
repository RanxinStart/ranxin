"""
LLM module for fact extraction using MiniMax M2.7.
Uses Anthropic SDK with MiniMax Anthropic Messages API compatibility.
"""
import json
import logging
from datetime import datetime
from typing import Optional

from anthropic import Anthropic

from src.core.config import ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL, MODEL_NAME

logger = logging.getLogger(__name__)

# Global client
_client: Optional[Anthropic] = None


def get_client() -> Anthropic:
    global _client
    if _client is None:
        _client = Anthropic(
            api_key=ANTHROPIC_API_KEY,
            base_url=ANTHROPIC_BASE_URL,
        )
    return _client


FACT_RETRIEVAL_PROMPT = """You are a Personal Information Organizer, specialized in accurately storing facts, user memories, and preferences. Your primary role is to extract relevant pieces of information from conversations and organize them into distinct, manageable facts.

Types of Information to Remember:
1. Personal Preferences: likes, dislikes, specific preferences
2. Important Personal Details: names, relationships, important dates
3. Plans and Intentions: upcoming events, trips, goals
4. Activity and Service Preferences: dining, travel, hobbies
5. Health and Wellness: dietary restrictions, fitness routines
6. Professional Details: job titles, work habits, career goals
7. Miscellaneous: favorite books, movies, brands

Input: Hi.
Output: {{"facts" : []}}

Input: There are branches in trees.
Output: {{"facts" : []}}

Input: Hi, my name is John. I am a software engineer.
Output: {{"facts" : ["Name is John", "Is a Software engineer"]}}

Input: Me favourite movies are Inception and Interstellar.
Output: {{"facts" : ["Favourite movies are Inception and Interstellar"]}}

Input: 昨天我和李明在深圳吃了一顿很棒的川菜。
Output: {{"facts" : ["和李明在深圳吃了一顿川菜"]}}

Return the facts in a json format as shown above.

Rules:
- Today's date is {date}.
- Detect the language of input and record facts in the same language.
- If no relevant facts, return {{"facts" : []}}.
- Only extract from user/assistant messages, not system messages.
- Return valid JSON only.
"""


def extract_facts(content: str, existing_memories: Optional[list[str]] = None) -> list[str]:
    """
    Extract facts from content using LLM.
    Falls back to returning empty list on error.
    """
    if not content or not content.strip():
        return []

    try:
        client = get_client()

        # Build prompt with existing memories context
        system_prompt = FACT_RETRIEVAL_PROMPT.format(date=datetime.now().strftime("%Y-%m-%d"))

        if existing_memories:
            context = "\n".join([f"- {m}" for m in existing_memories[:10]])
            system_prompt += f"\n\nExisting memories (for reference, do not repeat):\n{context}"

        message = client.messages.create(
            model=MODEL_NAME,
            max_tokens=500,
            system=system_prompt,
            messages=[
                {"role": "user", "content": [{"type": "text", "text": content}]}
            ],
            temperature=0.1,
        )

        # Extract text content from response
        result_text = ""
        for block in message.content:
            if block.type == "text":
                result_text += block.text

        result_text = result_text.strip()

        try:
            if "```json" in result_text:
                result_text = result_text.split("```json")[1].split("```")[0]
            elif "```" in result_text:
                result_text = result_text.split("```")[1].split("```")[0]

            result = json.loads(result_text)
            facts = result.get("facts", [])
            return [f for f in facts if f]
        except json.JSONDecodeError:
            logger.warning(f"Failed to parse LLM response: {result_text}")
            return []

    except Exception as e:
        logger.error(f"LLM error: {e}")
        return []
