export async function sendTelegramMessage(text: string, chatId?: string) {
  try {
    const response = await fetch('/api/send-telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: text,
        chatId: chatId
      }),
    });
    
    const result = await response.json();
    
    if (!response.ok) {
      console.error("Telegram API error:");
      return result;
    }
    
    return result;
  } catch (error) {
    console.error("Error sending Telegram message:");
  }
}
