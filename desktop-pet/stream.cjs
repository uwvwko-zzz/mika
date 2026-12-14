// Only render the quoted text field. Hold incomplete JSON escapes until the next chunk.
function visible(raw) {
  const value = raw.trimStart();
  if (!value || value.startsWith('`')) {
    if (!value.includes('{')) return '';
  } else if (!value.startsWith('{')) return raw;
  const match = /"text"\s*:\s*"/.exec(value);
  if (!match) return '';
  const tail = value.slice(match.index + match[0].length);
  const prefix = /^(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*/.exec(tail)[0];
  return JSON.parse('"' + prefix + '"').replace(/[\uD800-\uDBFF]$/, '');
}

module.exports = async function readStream(response, update, signal, metrics = {}) {
  let buffer = '';
  let raw = '';
  let previous = '';
  let finished = false;
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    signal.throwIfAborted();
    buffer += chunk;
    let split;
    while ((split = /\r?\n\r?\n/.exec(buffer))) {
      const block = buffer.slice(0,split.index);
      buffer = buffer.slice(split.index + split[0].length);
      const data = block.split(/\r?\n/).filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).trimStart()).join('\n').trim();
      if (!data) continue;
      if (data === '[DONE]') {
        finished = true;
        break;
      }
      const packet = JSON.parse(data);
      if (packet.usage) metrics.tokens = packet.usage.total_tokens;
      if (packet.error) throw Error('模型流式响应出错');
      const choice = packet.choices?.[0];
      if (choice?.finish_reason === 'length') throw Error('回复超出模型长度限制');
      if (choice?.finish_reason === 'stop') metrics.stopped = true;
      if (typeof choice?.delta?.content !== 'string') continue;
      raw += choice.delta.content;
      const text = visible(raw);
      if (text && text !== previous) update(text);
      previous = text;
    }
    if (finished) break;
  }
  signal.throwIfAborted();
  if ((!finished && !metrics.stopped) || !raw.trim()) throw Error('回复中断，请重试');
  return raw;
};
