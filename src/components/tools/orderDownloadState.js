// Order policy comes from the authenticated receipt, not from the author frame.
export function orderDownloadState(outputs, receipt, pageMode) {
  const acceptanceMode=receipt?.acceptanceMode ?? pageMode ?? 'manual'
  const acceptanceStatus=receipt?.acceptanceStatus ?? null
  return {acceptanceMode,acceptanceStatus,downloadableOutputIds:outputs.map(x=>x.outputId).filter(id=>acceptanceMode==='manual' || (acceptanceMode==='auto' && acceptanceStatus==='accepted' && receipt?.acceptedOutputId===id))}
}
