import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../services/api.service';

@Component({
  selector: 'app-login',
    standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css']
})
export class LoginComponent {
  email = '';
  password = '';
  error = '';

  constructor(private router: Router, private api: ApiService) {}

  login() {
    this.error = '';
    this.api.login(this.email, this.password).subscribe({
      next: (res:any) => {
        localStorage.setItem('token', res.token);
        localStorage.setItem('user', JSON.stringify(res.user));
        if (res.role === 'admin') this.router.navigate(['/admin']);
        else this.router.navigate(['/user']);
      },
      error: (err) => {
        this.error = err?.error?.error || 'Error de autenticación';
      }
    });
  }
}
