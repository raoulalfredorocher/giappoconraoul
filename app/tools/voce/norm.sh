#!/bin/sh
# norm.sh in out : compressione leggera + guadagno a -12 LUFS + limiter (true peak < -1 dBFS dopo mp3)
# Usato da gen.py dopo la sintesi; per rifare tutti i file: ls audio | xargs -P8 -I{} sh app/tools/voce/norm.sh audio/{} /tmp/n/{} e poi copiarli in audio/
in=$1; out=$2; T=${TARGET:--12}
C="highpass=f=60,acompressor=threshold=-26dB:ratio=3:attack=4:release=80:knee=6"
meas(){ ffmpeg -hide_banner -nostats -i "$1" -af "$2aloop=loop=7:size=2000000,ebur128=peak=true" -f null - 2>&1 | awk '/^ +I:/{i=$2} /^ +Peak:/{p=$2} END{print i, p}'; }
enc(){ ffmpeg -loglevel error -y -i "$in" -af "$C,volume=${1}dB,aresample=96000,alimiter=limit=0.7:attack=1:release=50:level=disabled,aresample=24000" -ac 1 -ar 24000 -c:a libmp3lame -b:a 48k "$out"; }
I=$(meas "$in" "$C," | cut -d' ' -f1)
G=$(awk -v t=$T -v i=$I 'BEGIN{g=t-i; if(g>20)g=20; if(g<-8)g=-8; print g}')
enc $G
set -- $(meas "$out" ""); O=$1
G2=$(awk -v t=$T -v o=$O -v g=$G 'BEGIN{d=t-o; if(d>0.7||d<-0.7){g=g+d; if(g>24)g=24; print g} else print ""}')
[ -n "$G2" ] && enc $G2
true
