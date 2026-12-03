"""
SUPABASE SAVE - Salva dados CryptoIDX na nuvem
================================================
Coleta dados em tempo real e salva no Supabase.

Uso: python supabase_save.py
"""
import asyncio
import json
import websockets
import os
import sys
import urllib.request
import urllib.error
from datetime import datetime

# ========================================================================
# CONFIGURACAO SUPABASE
# ========================================================================
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

SUPABASE_URL = os.getenv("SUPABASE_URL", "https://pijcvbknzptiipehpiuw.supabase.co")
SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")

# Config Binomo
AUTH_TOKEN = os.getenv("BINOMO_AUTH_TOKEN", "")
DEVICE_ID = os.getenv("BINOMO_DEVICE_ID", "")
BINOMO_WS = "wss://as.binomo.com/"

# Intervalo de salvamento (em segundos)
SAVE_INTERVAL = 30  # salva a cada 30 segundos

class SupabaseSaver:
    def __init__(self, pair="Z-CRY/IDX"):
        self.pair = pair
        self.data = []
        self.buy_count = 0
        self.sell_count = 0
        self.last_price = 0
        self.horizontal_volume = {}
        self.start_time = None
        self.save_count = 0
        
    def save_to_supabase(self, tick_data):
        """Salva dados no Supabase via REST API"""
        url = f"{SUPABASE_URL}/rest/v1/crypto_ticks"
        headers = {
            "apikey": SUPABASE_KEY,
            "Authorization": f"Bearer {SUPABASE_KEY}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal"
        }
        
        data = json.dumps(tick_data).encode('utf-8')
        
        req = urllib.request.Request(url, data=data, headers=headers, method='POST')
        
        try:
            with urllib.request.urlopen(req) as response:
                return response.status == 201
        except urllib.error.HTTPError as e:
            print(f"[ERRO] Supabase: {e.code} - {e.read().decode()}")
            return False
        except Exception as e:
            print(f"[ERRO] {e}")
            return False
            
    async def collect_and_save(self):
        """Coleta dados e salva periodicamente"""
        headers = {
            "Host": "as.binomo.com",
            "Origin": "https://binomo.com",
            "User-Agent": "Mozilla/5.0",
            "Cookie": f"authtoken={AUTH_TOKEN}; device_id={DEVICE_ID}; device_type=web",
            "Authorization-Token": AUTH_TOKEN,
            "Authorization-Version": "2",
            "Device-Id": DEVICE_ID,
            "Device-Type": "web",
        }
        
        print(f"\n{'='*60}")
        print(f"  SUPABASE SAVE - {self.pair}")
        print(f"  URL: {SUPABASE_URL}")
        print(f"  Intervalo: {SAVE_INTERVAL}s")
        print(f"{'='*60}\n")
        
        async with websockets.connect(BINOMO_WS, additional_headers=headers) as ws:
            await ws.send(f"subscribe:{self.pair}")
            resp = await asyncio.wait_for(ws.recv(), timeout=5)
            print("[OK] Conectado ao Binomo!")
            print(f"[OK] Supabase URL: {SUPABASE_URL}")
            print()
            
            self.start_time = datetime.now()
            last_save = datetime.now()
            
            print(f"[*] Coletando e salvando a cada {SAVE_INTERVAL}s...")
            print(f"[*] Pressione Ctrl+C para parar\n")
            
            while True:
                try:
                    msg = await asyncio.wait_for(ws.recv(), timeout=2)
                    data = json.loads(msg)
                    
                    if "data" in data and data["data"]:
                        for item in data["data"]:
                            if "assets" in item:
                                for asset in item["assets"]:
                                    self.process_tick(asset)
                                    
                except asyncio.TimeoutError:
                    pass
                
                # Salva periodicamente
                now = datetime.now()
                if (now - last_save).total_seconds() >= SAVE_INTERVAL and self.data:
                    self.save_batch()
                    last_save = now
                    
    def process_tick(self, asset):
        """Processa um tick"""
        price = asset.get("rate")
        bid = asset.get("bid")
        ask = asset.get("ask")
        
        if not price:
            return
            
        direction = "neutral"
        if self.last_price > 0:
            if price > self.last_price:
                self.buy_count += 1
                direction = "buy"
            elif price < self.last_price:
                self.sell_count += 1
                direction = "sell"
        
        tick = {
            "price": price,
            "bid": bid,
            "ask": ask,
            "direction": direction
        }
        self.data.append(tick)
        self.last_price = price
        
        # Progresso
        elapsed = (datetime.now() - self.start_time).total_seconds()
        if len(self.data) % 50 == 0:
            print(f"  [{elapsed:.0f}s] Ticks: {len(self.data)} | Preco: {price}")
            
    def save_batch(self):
        """Salva lote de dados no Supabase"""
        if not self.data:
            return
            
        # Calcula estatisticas
        prices = [t["price"] for t in self.data]
        
        # POC
        poc_price = 0
        poc_vol = 0
        
        # Delta
        total = self.buy_count + self.sell_count
        delta_pct = round((self.buy_count - self.sell_count) / total * 100, 2) if total > 0 else 0
        
        # Dados para salvar
        tick_data = {
            "pair": self.pair,
            "price": prices[-1],
            "bid": self.data[-1]["bid"],
            "ask": self.data[-1]["ask"],
            "spread": round(self.data[-1]["ask"] - self.data[-1]["bid"], 12) if self.data[-1]["ask"] and self.data[-1]["bid"] else None,
            "direction": self.data[-1]["direction"],
            "poc_price": poc_price,
            "poc_volume": poc_vol,
            "delta_pct": delta_pct,
            "total_ticks": len(self.data),
            "buy_count": self.buy_count,
            "sell_count": self.sell_count
        }
        
        # Salva no Supabase
        success = self.save_to_supabase(tick_data)
        
        self.save_count += 1
        
        if success:
            print(f"\n  [SAVE #{self.save_count}] OK! Preco: {prices[-1]} | Delta: {delta_pct:+.1f}%")
        else:
            print(f"\n  [SAVE #{self.save_count}] FALHOU!")
            
        # Limpa dados antigos
        self.data = self.data[-50:]
        
async def main():
    if not SUPABASE_KEY:
        print("[ERRO] Defina SUPABASE_KEY no ambiente ou no .env antes de iniciar.")
        sys.exit(1)
    saver = SupabaseSaver()
    
    try:
        await saver.collect_and_save()
    except KeyboardInterrupt:
        print(f"\n\n[*] Encerrado")
        print(f"[*] Total de saves: {saver.save_count}")

if __name__ == "__main__":
    asyncio.run(main())
