import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../services/api.service';
import { CommonModule } from '@angular/common';

interface UserVisit {
  date: string;
  entryTime: string;
  exitTime: string;
  price?: number;
}

@Component({
  selector: 'app-user',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './user.component.html',
  styleUrls: ['./user.component.css']
})
export class UserComponent implements OnInit {
  userHistory: UserVisit[] = [
    { date: '2025-09-10', entryTime: '09:00', exitTime: '17:00' },
    { date: '2025-09-11', entryTime: '08:30', exitTime: '12:30' }
  ];

  userVehicles: any[] = [];

  parkingSpots = Array(20).fill(null).map((_, i) => ({
    id: i + 1,
    occupied: Math.random() > 0.5
  }));

  constructor(private api: ApiService, private router: Router) {
    // Calcular precio para cada visita
    this.userHistory.forEach(visit => {
      visit.price = this.calculatePrice(visit.entryTime, visit.exitTime);
    });
  }

  logout() {
    try { localStorage.removeItem('token'); } catch(e) {}
    this.router.navigate(['/login']);
  }

  async ngOnInit() {
    try {
      const me: any = await this.api.me().toPromise();
      const vehicles: any = await this.api.getVehicles(me.id).toPromise();
      this.userVehicles = Array.isArray(vehicles) ? vehicles : [];
    } catch (err) {
      console.warn('No se pudieron obtener vehículos del usuario', err);
    }
  }

  calculatePrice(entryTime: string, exitTime: string): number {
    const [entryHour, entryMin] = entryTime.split(':').map(Number);
    const [exitHour, exitMin] = exitTime.split(':').map(Number);

    const entryTotalMin = entryHour * 60 + entryMin;
    const exitTotalMin = exitHour * 60 + exitMin;
    const diffMin = exitTotalMin - entryTotalMin;

    // Cada 30 minutos = 1 Bs
    const halfHours = Math.ceil(diffMin / 30);
    return halfHours * 1;
  }
}
