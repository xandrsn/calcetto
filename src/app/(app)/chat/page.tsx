import { ChatPanel } from "@/components/chat";
import { Glass } from "@/components/ui";

export default function ChatPage() {
  return (
    <Glass className="overflow-hidden">
      <ChatPanel full />
    </Glass>
  );
}
