import { Component, ElementRef, ViewChild, NgZone, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../services/api.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as cocoSsd from '@tensorflow-models/coco-ssd';
import * as tf from '@tensorflow/tfjs';

interface ParkingRecord {
  plate: string;
  model: string;
  date: string;
  entryTime: string;
  exitTime?: string;
  price?: number;
  color?: string;
  owner_name?: string;
  propietario?: string;
}

interface DetectionEntry {
  class: string;
  score: number;     
  time: string;      
}

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin.component.html',
  styleUrls: ['./admin.component.css'],
})
export class AdminComponent implements OnInit, OnDestroy {

  // start with empty list — will load from DB on init
  parkingRecords: ParkingRecord[] = [];

  newVehicle: any = { plate: '', model: '', color: '', propietario: '' };

  parkingSpots = Array(20).fill(null).map((_, i) => ({
    id: i + 1,
    occupied: Math.random() > 0.5
  }));

  // users management
  users: any[] = [];
  newUser: any = { name: '', email: '', password: '', role: 'user' };
  userMsg = '';
  userError = '';

  @ViewChild('videoEl', { static: false }) videoEl!: ElementRef<HTMLVideoElement>;
  @ViewChild('overlay', { static: false }) overlay!: ElementRef<HTMLCanvasElement>;

  private mediaStream: MediaStream | null = null;
  isStreaming = false;

  private model: any = null;
  detecting = false;
  private detectIntervalId: number | null = null;
  private resizeListener: any = null;

  lastDetections: any[] = [];

  detectionHistory: DetectionEntry[] = [];

  private lastSeenByClass: Record<string, number> = {};

  onlyCars = false;
  minConfidence = 0.4;
  historyMaxEntries = 100;

  constructor(private ngZone: NgZone, private api: ApiService, private router: Router) {
    this.parkingRecords.forEach(record => {
      if (record.exitTime) {
        record.price = this.calculatePrice(record.entryTime, record.exitTime);
      }
    });
  }

  logout() {
    try { localStorage.removeItem('token'); } catch(e) {}
    this.router.navigate(['/login']);
  }

  async ngOnInit() {
    try {
      console.log('Inicializando TensorFlow.js...');
      await tf.ready();
      console.log('Cargando modelo coco-ssd...');
      this.model = await cocoSsd.load();
      console.log('✅ Modelo coco-ssd cargado');
    } catch (err) {
      console.error('Error cargando modelo TFJS:', err);
      alert('No se pudo cargar el modelo de detección. Revisa la consola para más detalles.');
    }
    // intentar cargar vehículos desde el backend
    try {
      const res: any = await this.api.getVehicles().toPromise();
      if (Array.isArray(res) && res.length) {
        this.parkingRecords = res.map((v: any) => ({
          id: v.id,
          plate: v.plate,
          model: v.model || '',
          color: v.color || '',
          propietario: v.propietario || v.owner_name || '',
          date: v.entry_time ? new Date(v.entry_time).toISOString().split('T')[0] : (v.created_at ? new Date(v.created_at).toISOString().split('T')[0] : ''),
          entryTime: v.entry_time ? new Date(v.entry_time).toTimeString().slice(0,5) : '',
          exitTime: v.exit_time ? new Date(v.exit_time).toTimeString().slice(0,5) : undefined,
          price: v.price ?? undefined
        }));
      }
    } catch (err) {
      console.warn('No se pudieron cargar vehículos desde API', err);
    }
    // cargar usuarios para administración (si es admin)
    try {
      const u: any = await this.api.getUsers().toPromise();
      if (Array.isArray(u)) this.users = u;
    } catch (err) {
      // probablemente no es admin o hay error; ignorar silenciosamente
    }
  }

  async startCamera() {
    if (this.isStreaming) return;
    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      const video = this.videoEl.nativeElement;
      video.srcObject = this.mediaStream;
      await video.play();

      this.isStreaming = true;
      this.resizeCanvas();

      this.resizeListener = () => this.resizeCanvas();
      window.addEventListener('resize', this.resizeListener);
    } catch (err) {
      console.error('Error al acceder a la cámara:', err);
      alert('No se pudo acceder a la cámara. Revisa permisos o dispositivo.');
    }
  }

  stopCamera() {
    if (!this.isStreaming) return;
    try {
      this.mediaStream?.getTracks().forEach(t => t.stop());
    } catch (e) { /* ignore */ }
    this.mediaStream = null;
    this.isStreaming = false;

    if (this.detecting) this.toggleDetecting();

    if (this.overlay?.nativeElement) {
      const ctx = this.overlay.nativeElement.getContext('2d')!;
      ctx.clearRect(0, 0, this.overlay.nativeElement.width, this.overlay.nativeElement.height);
    }

    if (this.resizeListener) {
      window.removeEventListener('resize', this.resizeListener);
      this.resizeListener = null;
    }
  }

  resizeCanvas() {
    const video = this.videoEl?.nativeElement;
    const canvas = this.overlay?.nativeElement;
    if (!video || !canvas) return;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    canvas.style.width = (video.clientWidth) + 'px';
    canvas.style.height = (video.clientHeight) + 'px';
    canvas.style.position = 'absolute';
    canvas.style.left = video.offsetLeft + 'px';
    canvas.style.top = video.offsetTop + 'px';
  }

  toggleDetecting() {
    this.detecting = !this.detecting;
    if (this.detecting) this.startDetecting();
    else this.stopDetecting();
  }

  startDetecting() {
    if (!this.isStreaming) {
      alert('Primero inicia la cámara');
      this.detecting = false;
      return;
    }
    if (!this.model) {
      alert('Modelo no cargado aún. Espera unos segundos e inténtalo de nuevo.');
      this.detecting = false;
      return;
    }
    this.detectIntervalId = window.setInterval(() => this.detectFrame(), 600) as unknown as number;
  }

  stopDetecting() {
    if (this.detectIntervalId !== null) {
      clearInterval(this.detectIntervalId);
      this.detectIntervalId = null;
    }
    this.detecting = false;

    if (this.overlay?.nativeElement) {
      const ctx = this.overlay.nativeElement.getContext('2d')!;
      ctx.clearRect(0, 0, this.overlay.nativeElement.width, this.overlay.nativeElement.height);
    }
    this.lastDetections = [];
  }

  private async detectFrame() {
    if (!this.videoEl?.nativeElement || !this.model || !this.overlay?.nativeElement) return;
    const video = this.videoEl.nativeElement;

    try {
      const predictions = await this.model.detect(video);

      this.ngZone.run(() => {
        this.lastDetections = predictions;
        this.drawDetections(predictions);
      });

      const now = Date.now();
      const cooldownMs = 3000;

      for (const p of predictions) {
        const cls: string = p.class;
        const score: number = p.score;

        if (score < this.minConfidence) continue;

        if (this.onlyCars) {
          const carClasses = ['car', 'truck', 'bus', 'motorcycle'];
          if (!carClasses.includes(cls)) continue;
        }

        const lastSeen = this.lastSeenByClass[cls] ?? 0;
        if (now - lastSeen < cooldownMs) {

          continue;
        }

        const entry: DetectionEntry = {
          class: cls,
          score: score,
          time: new Date().toLocaleString(),
        };

        this.detectionHistory.unshift(entry);

        if (this.detectionHistory.length > this.historyMaxEntries) {
          this.detectionHistory.pop();
        }

        this.lastSeenByClass[cls] = now;
      }

    } catch (err) {
      console.error('Error en detectFrame:', err);
    }
  }

  private drawDetections(predictions: any[]) {
    const canvas = this.overlay.nativeElement;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, canvas.width, canvas.height);


    ctx.lineWidth = 2;
    ctx.font = '18px Arial';
    ctx.textBaseline = 'top';

    predictions.forEach((p: any) => {
      const [x, y, w, h] = p.bbox;

      const color = this.colorForClass(p.class);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.strokeRect(x, y, w, h);
      const label = `${p.class} ${Math.round(p.score * 100)}%`;
      const textX = x + 4;
      const textY = y - 22 >= 0 ? y - 22 : y + 4;
      ctx.fillText(label, textX, textY);
    });
  }

  private colorForClass(cls: string) {

    let hash = 0;
    for (let i = 0; i < cls.length; i++) hash = cls.charCodeAt(i) + ((hash << 5) - hash);
    const c = (hash & 0x00FFFFFF).toString(16).toUpperCase();
    return '#' + '00000'.substring(0, 6 - c.length) + c;
  }

  clearHistory() {
    this.detectionHistory = [];
    this.lastSeenByClass = {};
  }

  exportHistoryCSV() {
    if (!this.detectionHistory.length) {
      alert('No hay detecciones para exportar.');
      return;
    }
    // Use semicolon delimiter and UTF-8 BOM so Excel (locales with comma as decimal) parses columns
    const delimiter = ';';
    const header = ['timestamp', 'class', 'confidence_percent'];
    const rows = this.detectionHistory.map(e => [e.time, e.class, Math.round(e.score * 100).toString()]);

    // escape fields with double quotes and double-up any embedded quotes
    const esc = (v: any) => '"' + String(v).replace(/"/g, '""') + '"';
    const csvLines = [header, ...rows].map(r => r.map(esc).join(delimiter));
    const csv = csvLines.join('\r\n');

    // prepend UTF-8 BOM to help Excel detect encoding
    const bom = '\uFEFF';
    const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `detections_${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  ngOnDestroy() {
    this.stopDetecting();
    this.stopCamera();
  }

  addVehicle() {
    if (!this.newVehicle.plate || !this.newVehicle.model) return;
    const payload: any = { plate: this.newVehicle.plate, model: this.newVehicle.model, color: this.newVehicle.color || '' };
    if (this.newVehicle.propietario) payload.propietario = this.newVehicle.propietario;
    this.api.addVehicle(payload).subscribe({ 
      next: (v: any) => {
        // recargar lista de vehículos desde API
        this.api.getVehicles().subscribe((res:any)=>{
          if (Array.isArray(res)) this.parkingRecords = res.map((v:any)=>({ id: v.id, plate: v.plate, model: v.model || '', color: v.color || '', propietario: v.propietario || v.owner_name || '', date: v.entry_time ? new Date(v.entry_time).toISOString().split('T')[0] : '', entryTime: v.entry_time ? new Date(v.entry_time).toTimeString().slice(0,5) : '', exitTime: v.exit_time ? new Date(v.exit_time).toTimeString().slice(0,5) : undefined, price: v.price ?? undefined }));
        });
      },
      error: (err) => { console.error('Error agregando vehículo', err); }
    });
    this.newVehicle = { plate: '', model: '', color: '', propietario: '' };
  }

  createUser() {
    this.userMsg = '';
    this.userError = '';
    if (!this.newUser.email || !this.newUser.password || !this.newUser.name) {
      this.userError = 'Rellena todos los campos';
      return;
    }
    // debug: mostrar token almacenado en localStorage
    try {
      console.log('[AdminComponent] token:', localStorage.getItem('token'));
    } catch (e) {}

    this.api.createUser(this.newUser).subscribe({
      next: (u:any) => {
        this.userMsg = 'Usuario creado correctamente';
        // recargar lista de usuarios desde API para asegurar consistencia
        this.api.getUsers().subscribe({ next: (list:any)=>{ if (Array.isArray(list)) this.users = list; }, error: ()=>{} });
        this.newUser = { name: '', email: '', password: '', role: 'user' };
      },
      error: (err) => {
        console.error('Error creando usuario', err);
        this.userError = err?.error?.error || err?.message || 'Error creando usuario';
      }
    });
  }

  updateUserRole(user: any, role: string) {
    this.userMsg = '';
    this.userError = '';
    try { console.log('[AdminComponent] updateUserRole user:', user, 'newRole:', role, 'token:', localStorage.getItem('token')); } catch(e){}
    this.api.updateUser(user.id, { role }).subscribe({
      next: (u:any) => {
        this.userMsg = 'Usuario actualizado';
        // refresh list
        this.api.getUsers().subscribe({ next: (list:any)=>{ if (Array.isArray(list)) this.users = list; }, error: ()=>{} });
      },
      error: (err)=> {
        console.error('Error actualizando usuario', err);
        this.userError = err?.error?.error || 'Error actualizando usuario';
      }
    });
  }

  deleteUser(user: any) {
    if (!confirm(`Eliminar usuario ${user.email}?`)) return;
    this.userMsg = '';
    this.userError = '';
    this.api.deleteUser(user.id).subscribe({
      next: ()=> {
        this.userMsg = 'Usuario eliminado';
        this.api.getUsers().subscribe({ next: (list:any)=>{ if (Array.isArray(list)) this.users = list; }, error: ()=>{} });
      },
      error: (err)=> {
        console.error('Error eliminando usuario', err);
        this.userError = err?.error?.error || 'Error eliminando usuario';
      }
    });
  }

  finalizeExit(record: ParkingRecord) {
    // persist finalize via API
    if (!('id' in record)) {
      const now = new Date();
      record.exitTime = now.toTimeString().slice(0, 5);
      record.price = this.calculatePrice(record.entryTime, record.exitTime);
      return;
    }
    this.api.finalizeVehicle((record as any).id).subscribe({
      next: (v:any) => {
        // update local record from server response
        record.exitTime = v.exit_time ? new Date(v.exit_time).toTimeString().slice(0,5) : undefined;
        record.price = v.price ?? undefined;
      },
      error: (err) => {
        console.error('Error finalizando vehículo', err);
      }
    });
  }

  calculatePrice(entryTime: string, exitTime: string): number {
    const [entryHour, entryMin] = entryTime.split(':').map(Number);
    const [exitHour, exitMin] = exitTime.split(':').map(Number);

    const entryTotalMin = entryHour * 60 + entryMin;
    const exitTotalMin = exitHour * 60 + exitMin;
    const diffMin = exitTotalMin - entryTotalMin;

    const halfHours = Math.ceil(diffMin / 30);
    return halfHours * 1;
  }
}
