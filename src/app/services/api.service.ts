import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';

const API_BASE = 'http://localhost:3001/api';

@Injectable({ providedIn: 'root' })
export class ApiService {
  constructor(private http: HttpClient) {}

  private authHeaders() {
    const token = localStorage.getItem('token');
    if (!token) return {};
    return { headers: new HttpHeaders({ Authorization: `Bearer ${token}` }) };
  }

  login(email: string, password: string): Observable<any> {
    return this.http.post(`${API_BASE}/login`, { email, password });
  }

  me(): Observable<any> {
    return this.http.get(`${API_BASE}/me`, this.authHeaders());
  }

  getUsers(): Observable<any> {
    return this.http.get(`${API_BASE}/users`, this.authHeaders());
  }

  getVehicles(filter?: any): Observable<any> {
    let url = `${API_BASE}/vehicles`;
    if (filter && filter.propietario) url += `?propietario=${encodeURIComponent(filter.propietario)}`;
    return this.http.get(url, this.authHeaders());
  }

  addVehicle(payload: any) {
    return this.http.post(`${API_BASE}/vehicles`, payload, this.authHeaders());
  }

  finalizeVehicle(id: number) {
    return this.http.post(`${API_BASE}/vehicles/${id}/finalize`, {}, this.authHeaders());
  }

  createUser(payload: any) {
    const opts = this.authHeaders();
    try {
      console.log('[ApiService] createUser payload:', payload, 'opts:', opts);
    } catch (e) {}
    return this.http.post(`${API_BASE}/users`, payload, opts);
  }

  updateUser(id: number, payload: any) {
    const opts = this.authHeaders();
    try { console.log('[ApiService] updateUser id:', id, 'payload:', payload, 'opts:', opts); } catch(e){}
    return this.http.put(`${API_BASE}/users/${id}`, payload, opts);
  }

  deleteUser(id: number) {
    return this.http.delete(`${API_BASE}/users/${id}`, this.authHeaders());
  }
}
