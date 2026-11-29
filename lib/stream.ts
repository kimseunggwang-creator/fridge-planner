// AI 응답이 오래 걸려도 중간 서버(Codespaces, Vercel 등)가 연결을 끊지 않도록
// 작업이 끝날 때까지 5초마다 "ping" 줄을 보내고, 마지막 줄에 실제 결과를 보낸다.
// 중간 진행 상황은 {"progress": ...} 줄로 바로 보낸다 (예: 영수증 확인 완료).
// 응답 형식: 여러 줄의 텍스트. 마지막 줄이 {"status": 200, "body": {...}}

export type StreamResult = { status: number; body: unknown };
export type Emit = (progress: Record<string, unknown>) => void;

function errorResult(e: unknown): StreamResult {
  // AiError(lib/gemini.ts)는 사용자용 메시지와 상태 코드를 가지고 있음
  const err = e as { userMessage?: string; status?: number; name?: string; code?: string; retryAfter?: number; resetAt?: number };
  if (err?.userMessage) {
    return {
      status: err.status ?? 500,
      body: { error: err.userMessage, code: err.code, retryAfter: err.retryAfter, resetAt: err.resetAt },
    };
  }
  if (err?.name === "SyntaxError") {
    return { status: 502, body: { error: "AI 응답 형식이 올바르지 않아요. 다시 시도해 주세요." } };
  }
  console.error(e);
  return { status: 500, body: { error: "처리 중 오류가 발생했어요. 다시 시도해 주세요." } };
}

export function streamJson(work: (emit: Emit) => Promise<StreamResult>): Response {
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (line: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(line + "\n"));
        } catch {
          // 사용자가 이미 연결을 끊음
        }
      };
      send("ping");
      timer = setInterval(() => send("ping"), 5000);

      let result: StreamResult;
      try {
        result = await work((progress) => send(JSON.stringify({ progress })));
      } catch (e) {
        result = errorResult(e);
      }
      clearInterval(timer);
      send(JSON.stringify(result));
      closed = true;
      try {
        controller.close();
      } catch {
        // 이미 닫힘
      }
    },
    cancel() {
      if (timer) clearInterval(timer);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      // 압축·버퍼링을 막아야 ping과 진행 상황이 바로바로 전달됨
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
